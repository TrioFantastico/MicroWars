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
