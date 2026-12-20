import type { Team, Vec2 } from '@microwars/shared';
import { worldToScreen, type IsoConfig } from './projection';
import type { ArenaZones } from './zones';

/**
 * Ana kamera görünümü (saf): zoom ve kameranın ortaladığı dünya (ekran düzlemi) noktası.
 * Phaser kamerası centerOn + setZoom ile kurulur; yakınlaşma kamera merkezinden olur:
 * dünya = merkez + (ekran - boyut/2) / zoom.
 */
export interface CameraView {
  zoom: number;
  centerX: number;
  centerY: number;
}

export interface Viewport {
  width: number;
  height: number;
  /** Üst ve alt UI şeritlerinin yüksekliği (px); görünür alan aradaki bant. */
  topBar: number;
  bottomBar: number;
}

export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Yerleşimde kendi yarıya yakınlaşma (görsel). */
export const PLACEMENT_ZOOM = 1.45;

export const FULL_VIEW = (vp: Viewport): CameraView => ({
  zoom: 1,
  centerX: vp.width / 2,
  centerY: vp.height / 2,
});

/** Takımın kendi yarısının ekrandaki sınır kutusu (zoom 1). */
export function ownHalfBounds(arena: ArenaZones, team: Team, iso: IsoConfig): Bounds {
  const { width, height, neutralDepth } = arena;
  const [y0, y1] =
    team === 0 ? [(height + neutralDepth) / 2, height] : [0, (height - neutralDepth) / 2];
  const corners = [
    { x: 0, y: y0 },
    { x: width, y: y0 },
    { x: width, y: y1 },
    { x: 0, y: y1 },
  ].map((p) => worldToScreen(p, team, arena, iso));
  return {
    left: Math.min(...corners.map((c) => c.x)),
    right: Math.max(...corners.map((c) => c.x)),
    top: Math.min(...corners.map((c) => c.y)),
    bottom: Math.max(...corners.map((c) => c.y)),
  };
}

/**
 * Kutuya yakınlaşan görünüm: zoom en fazla desired, kutu üst ve alt şeritlerin arasındaki
 * banda ve ekran genişliğine sığacak kadar; kutunun ortası bandın ortasına düşer.
 */
export function focusView(bounds: Bounds, vp: Viewport, desired = PLACEMENT_ZOOM): CameraView {
  const bandHeight = vp.height - vp.topBar - vp.bottomBar;
  const zoom = Math.min(
    desired,
    bandHeight / (bounds.bottom - bounds.top),
    vp.width / (bounds.right - bounds.left),
  );
  const bandCenterY = vp.topBar + bandHeight / 2;
  const cx = (bounds.left + bounds.right) / 2;
  const cy = (bounds.top + bounds.bottom) / 2;
  return { zoom, centerX: cx, centerY: cy - (bandCenterY - vp.height / 2) / zoom };
}

/** Ekran pikseli (girdi) → kameranın gördüğü dünya noktası. */
export function screenToCamera(s: Vec2, view: CameraView, vp: Viewport): Vec2 {
  return {
    x: view.centerX + (s.x - vp.width / 2) / view.zoom,
    y: view.centerY + (s.y - vp.height / 2) / view.zoom,
  };
}

/** Dünya noktası → ekran pikseli. */
export function cameraToScreen(w: Vec2, view: CameraView, vp: Viewport): Vec2 {
  return {
    x: (w.x - view.centerX) * view.zoom + vp.width / 2,
    y: (w.y - view.centerY) * view.zoom + vp.height / 2,
  };
}

/** Yerleşimde elle yakınlaştırma sınırları (görsel); 1 = tam görünüm. */
export const ZOOM_RANGE = { min: 1, max: 2.5 } as const;
/** Fare tekerleğinde piksel başına yakınlaşma (üstel: ileri + geri aynı yere döner). */
const WHEEL_ZOOM_PER_PX = 0.0015;
/** Dokunulan grubun ekrandaki en küçük yarı boyutu (CSS px). */
export const TOUCH_RADIUS_CSS = { x: 32, y: 22 } as const;
/** Çift dokunuş: iki dokunuş arası en fazla süre (ms) ve uzaklık (CSS px). */
export const DOUBLE_TAP = { ms: 300, distanceCss: 30 } as const;

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** Görünen parça [min, max] dışına taşmayan merkez; parça daha büyükse aralığın ortası. */
function clampCenter(center: number, visible: number, min: number, max: number): number {
  if (visible >= max - min) return (min + max) / 2;
  return clamp(center, min + visible / 2, max - visible / 2);
}

/**
 * Zoom'u ZOOM_RANGE'e, kamerayı haritaya sınırlar: şeritler arasındaki bant hiçbir zaman tam
 * görünümün (zoom 1) gösterdiği alanın dışını göstermez. Zoom 1'de sonuç FULL_VIEW'dur.
 */
export function clampView(view: CameraView, vp: Viewport): CameraView {
  const zoom = clamp(view.zoom, ZOOM_RANGE.min, ZOOM_RANGE.max);
  const bottom = vp.height - vp.bottomBar;
  // Bandın ortası ekran ortasında değil: şeritlerin yükseklik farkı kadar kayık.
  const bandOffset = ((vp.topBar + bottom) / 2 - vp.height / 2) / zoom;
  const bandY = clampCenter(
    view.centerY + bandOffset,
    (bottom - vp.topBar) / zoom,
    vp.topBar,
    bottom,
  );
  return {
    zoom,
    centerX: clampCenter(view.centerX, vp.width / zoom, 0, vp.width),
    centerY: bandY - bandOffset,
  };
}

/** Verilen dünya noktası ekranda at'in altında kalacak görünüm (harita içinde). */
function anchoredView(world: Vec2, at: Vec2, desiredZoom: number, vp: Viewport): CameraView {
  const zoom = clamp(desiredZoom, ZOOM_RANGE.min, ZOOM_RANGE.max);
  return clampView(
    {
      zoom,
      centerX: world.x - (at.x - vp.width / 2) / zoom,
      centerY: world.y - (at.y - vp.height / 2) / zoom,
    },
    vp,
  );
}

/** İki parmağın ekran konumları. */
export type FingerPair = readonly [Vec2, Vec2];

const middle = ([a, b]: FingerPair): Vec2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const spread = ([a, b]: FingerPair): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * İki parmak hareketi: parmak arası zoom'u, ortaları kaydırmayı belirler. Hareket başındaki
 * görünüme ve parmaklara göre hesaplanır (hata birikmez).
 */
export function pinchView(
  start: CameraView,
  from: FingerPair,
  to: FingerPair,
  vp: Viewport,
): CameraView {
  const ratio = spread(to) / Math.max(1, spread(from));
  return anchoredView(screenToCamera(middle(from), start, vp), middle(to), start.zoom * ratio, vp);
}

/** Fare tekerleği: imlecin altındaki nokta yerinde kalır. deltaY > 0 uzaklaştırır. */
export function wheelView(view: CameraView, at: Vec2, deltaY: number, vp: Viewport): CameraView {
  const zoom = view.zoom * Math.exp(-deltaY * WHEEL_ZOOM_PER_PX);
  return anchoredView(screenToCamera(at, view, vp), at, zoom, vp);
}

/**
 * Grubun dokunma elipsi (kamera düzleminde yarı boyut): kendi boyutu, ama ekranda en az
 * TOUCH_RADIUS_CSS. displayScale: oyun pikseli / CSS pikseli (FIT ölçekleme).
 */
export function touchRadii(
  own: { rx: number; ry: number },
  zoom: number,
  displayScale: number,
): { rx: number; ry: number } {
  const perCss = displayScale / zoom;
  return {
    rx: Math.max(own.rx, TOUCH_RADIUS_CSS.x * perCss),
    ry: Math.max(own.ry, TOUCH_RADIUS_CSS.y * perCss),
  };
}

/** Dokunuş: oyun pikselinde yer ve zaman (ms). */
export interface Tap extends Vec2 {
  at: number;
}

/** İkinci dokunuş ilkinin çifti mi. */
export function isDoubleTap(previous: Tap | null, tap: Tap, displayScale: number): boolean {
  if (!previous || tap.at - previous.at > DOUBLE_TAP.ms) return false;
  const distance = Math.hypot(tap.x - previous.x, tap.y - previous.y);
  return distance / displayScale <= DOUBLE_TAP.distanceCss;
}
