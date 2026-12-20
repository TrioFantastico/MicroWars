import type { Vec2 } from '@microwars/shared';

/**
 * Mermi uçuşu (saf, görsel): kaynaktan hedefe düz çizgi + yukarı doğru hafif yay.
 * Yay yüksekliği mesafeyle orantılı, üst sınırlı. Açı uçuş yönü (yayın teğeti).
 */
export const FLIGHT = {
  ms: 180,
  /** Yay yüksekliği = mesafe × oran (en fazla maxArc px). */
  arcRatio: 0.15,
  maxArc: 40,
  /** Mermi gövdeden çıkar ve gövdeye varır (ayaktan yukarı, px). */
  bodyDy: -14,
  /** Görünürlük için tek ölçek sabiti. */
  scale: 1.5,
} as const;

export function arcHeight(from: Vec2, to: Vec2): number {
  return Math.min(FLIGHT.maxArc, Math.hypot(to.x - from.x, to.y - from.y) * FLIGHT.arcRatio);
}

/** k ∈ [0, 1] anındaki konum ve yön (radyan). */
export function flightAt(
  from: Vec2,
  to: Vec2,
  k: number,
  height: number,
): Vec2 & { angle: number } {
  const x = from.x + (to.x - from.x) * k;
  const y = from.y + (to.y - from.y) * k - Math.sin(k * Math.PI) * height;
  const dx = to.x - from.x;
  const dy = to.y - from.y - Math.cos(k * Math.PI) * Math.PI * height;
  return { x, y, angle: Math.atan2(dy, dx) };
}
