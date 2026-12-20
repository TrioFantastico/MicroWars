import type { Vec2 } from '@microwars/shared';
import type { Bounds } from '../iso/camera';

/**
 * Yerleşimin dokunma hesapları (saf). Ölçüler CSS pikseli: parmak her ekranda aynı büyüklükte.
 * displayScale: oyun pikseli / CSS pikseli (FIT ölçekleme; telefonda ~2).
 */

/** Grubun dokunma dairesinin ekrandaki en küçük yarıçapı. */
export const TOUCH_RADIUS_CSS = 32;
/** Dokunmatikte sürüklenen grup parmağın bu kadar üstünde durur (parmak kapatmasın). */
export const DRAG_LIFT_CSS = 48;
/** Butonun ekrandaki en küçük dokunma kenarı. */
export const MIN_BUTTON_CSS = 44;

/** Kamera düzleminde dokunma yarıçapı: grubun kendi yarıçapı, ama ekranda en az TOUCH_RADIUS_CSS. */
export function touchRadius(ownRadius: number, zoom: number, displayScale: number): number {
  return Math.max(ownRadius, (TOUCH_RADIUS_CSS * displayScale) / zoom);
}

export interface TouchTarget extends Vec2 {
  id: number;
  radius: number;
}

/** Dairesi noktayı içeren gruplardan merkezi en yakın olanı; yoksa null. */
export function nearestTarget(p: Vec2, targets: readonly TouchTarget[]): number | null {
  let best: { id: number; distance: number } | null = null;
  for (const t of targets) {
    const distance = Math.hypot(p.x - t.x, p.y - t.y);
    if (distance <= t.radius && (!best || distance < best.distance)) best = { id: t.id, distance };
  }
  return best?.id ?? null;
}

/** Sürüklenen grubun ekrandaki yeri: dokunmatikte parmağın üstü, farede imlecin kendisi. */
export function dragPoint(pointer: Vec2, touch: boolean, displayScale: number): Vec2 {
  return touch ? { x: pointer.x, y: pointer.y - DRAG_LIFT_CSS * displayScale } : pointer;
}

/**
 * Bırakış alt çubuğa mı (grup geri çekilir). Parmak çubuğun üstünde ama yukarıda duran grup geçerli
 * bir yerdeyse hayır: kendi yarının çubuğa yakın kısmına ancak böyle yerleştirilir.
 */
export function dropsOnBar(pointer: Vec2, at: Vec2, barTop: number, validAt: boolean): boolean {
  return at.y >= barTop || (pointer.y >= barTop && !validAt);
}

/** Merkezi ve boyu verilen kenarı en az min'e büyütür, [low, high] içine kaydırır. */
function grow(center: number, size: number, min: number, low: number, high: number) {
  const length = Math.min(Math.max(size, min), high - low);
  const start = Math.max(low, Math.min(high - length, center - length / 2));
  return { start, end: start + length };
}

/** Butonun dokunma alanı (oyun pikseli): ekranda en az MIN_BUTTON_CSS, bounds içinde kalır. */
export function buttonTouchArea(
  button: Vec2 & { width: number; height: number },
  displayScale: number,
  bounds: Bounds,
): Bounds {
  const min = MIN_BUTTON_CSS * displayScale;
  const x = grow(button.x, button.width, min, bounds.left, bounds.right);
  const y = grow(button.y, button.height, min, bounds.top, bounds.bottom);
  return { left: x.start, right: x.end, top: y.start, bottom: y.end };
}
