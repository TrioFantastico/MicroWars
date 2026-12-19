/**
 * Çizim derinliği: ekranda aşağıda olan önde çizilir.
 * Katman, aynı ekranY'deki nesneleri ayırır (zemin < birim < efekt).
 */
export const DepthLayer = {
  ground: 0,
  unit: 1,
  effect: 2,
} as const;
export type DepthLayer = (typeof DepthLayer)[keyof typeof DepthLayer];

/** Bir katmanın kapladığı derinlik aralığı; ekranY bundan küçük kalır. */
export const LAYER_SPAN = 100_000;

export function depthFromScreenY(screenY: number, layer: DepthLayer = DepthLayer.unit): number {
  return layer * LAYER_SPAN + screenY;
}
