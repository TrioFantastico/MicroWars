import type { Vec2 } from '@microwars/shared';

/** Ekranda eksenlere hizalı dikdörtgen (oyun pikseli). */
export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Tutulabilecek yapı: taban karesinde mi, görselin ekran sınırları ve çizim derinliği. */
export interface PickCandidate {
  readonly inFootprint: boolean;
  readonly bounds: ScreenRect | null;
  readonly depth: number;
}

export const rectContains = (r: ScreenRect, p: Vec2): boolean =>
  p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;

/** Noktaların sınır kutusu; liste boşsa null. */
export function boundsOf(points: readonly Vec2[]): ScreenRect | null {
  if (points.length === 0) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/**
 * Basılan noktadaki yapı (saf): tutma alanı taban karesi ile görselin sınırlarının birleşimi.
 * Birden çok yapı tutuyorsa öndeki (derinliği en yüksek) seçilir; eşitlikte listedeki ilki.
 */
export function pickStructure<T extends PickCandidate>(
  candidates: readonly T[],
  p: Vec2,
): T | undefined {
  let best: T | undefined;
  for (const c of candidates) {
    const hit = c.inFootprint || (c.bounds !== null && rectContains(c.bounds, p));
    if (hit && (best === undefined || c.depth > best.depth)) best = c;
  }
  return best;
}
