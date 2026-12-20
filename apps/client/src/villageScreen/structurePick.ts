import type { Vec2 } from '@microwars/shared';

/** Ekranda eksenlere hizalı dikdörtgen (oyun pikseli). */
export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Tutulabilecek yapı: taban karesinde mi, görselin basılan noktada dolu olup olmadığı ve çizim
 * derinliği. `visualHit` dışarıdan verilir (piksel okuma Phaser'a bağlı, burada enjekte edilir).
 */
export interface PickCandidate {
  readonly inFootprint: boolean;
  readonly visualHit: (p: Vec2) => boolean;
  readonly depth: number;
}

/** Bu alfanın (0-255) üstündeki piksel dolu sayılır. */
export const ALPHA_THRESHOLD = 0;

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

/** Sprite karesi: ekrandaki sınırları ve kenar uzunluğu (kaynak piksel). */
export interface SpriteFrameArea {
  readonly bounds: ScreenRect;
  readonly frameSize: number;
}

/** Ekran noktası → kare pikseli (tam sayı); kare dışındaysa null. */
export function framePixelAt(area: SpriteFrameArea, p: Vec2): Vec2 | null {
  const { bounds: b, frameSize } = area;
  if (!rectContains(b, p)) return null;
  const toPixel = (v: number, start: number, end: number) =>
    Math.min(frameSize - 1, Math.floor(((v - start) / (end - start)) * frameSize));
  return { x: toPixel(p.x, b.left, b.right), y: toPixel(p.y, b.top, b.bottom) };
}

/**
 * Sprite pikselinde dolu mu: `readAlpha` kare pikselinin alfasını (0-255) ya da okunamıyorsa
 * null verir. Saydam kenar tutmaz.
 */
export function spriteHit(
  area: SpriteFrameArea,
  p: Vec2,
  readAlpha: (px: number, py: number) => number | null,
): boolean {
  const px = framePixelAt(area, p);
  if (!px) return false;
  const alpha = readAlpha(px.x, px.y);
  return alpha !== null && alpha > ALPHA_THRESHOLD;
}

function frontmost<T extends PickCandidate>(list: readonly T[]): T | undefined {
  let best: T | undefined;
  for (const c of list) if (best === undefined || c.depth > best.depth) best = c;
  return best;
}

/**
 * Basılan noktadaki yapı (saf). Önce görselin dolu kısmı: yapılara önden arkaya bakılır,
 * noktada saydam olmayan pikseli olan ilk (en öndeki) yapı seçilir. Hiçbirinin pikseli yoksa
 * taban karesi: nokta bir tabandaysa o yapı (birden çoksa öndeki). Eşit derinlikte listedeki ilki.
 */
export function pickStructure<T extends PickCandidate>(
  candidates: readonly T[],
  p: Vec2,
): T | undefined {
  return (
    frontmost(candidates.filter((c) => c.visualHit(p))) ??
    frontmost(candidates.filter((c) => c.inFootprint))
  );
}

/** Seviye rozeti: ekran sınırları ve sahibinin çizim derinliği. */
export interface BadgeCandidate {
  readonly bounds: ScreenRect;
  readonly depth: number;
}

/**
 * Basılan noktadaki rozet (saf). Rozetler her zaman en üstte çizildiği için yapı seçiminden önce
 * bakılır; üst üste binenlerden öndeki yapınınki, eşitlikte listedeki ilki.
 */
export function pickBadge<T extends BadgeCandidate>(badges: readonly T[], p: Vec2): T | undefined {
  let best: T | undefined;
  for (const b of badges) {
    if (rectContains(b.bounds, p) && (best === undefined || b.depth > best.depth)) best = b;
  }
  return best;
}

/**
 * Basılan noktadaki yapının id'si (saf): önce rozet (her kenarı en az minBadge), yoksa yapı.
 * Nokta ve sınırlar köyün çizildiği düzlemde (kamera dönüşümünden önce).
 */
export function pickAt(
  p: Vec2,
  badges: readonly (BadgeCandidate & { readonly id: string })[],
  structures: readonly (PickCandidate & { readonly id: string })[],
  minBadge: number,
): string | undefined {
  const areas = badges.map((b) => ({ ...b, bounds: expandToMin(b.bounds, minBadge) }));
  return (pickBadge(areas, p) ?? pickStructure(structures, p))?.id;
}

/** Dikdörtgeni merkezi sabit kalarak her kenarda en az `minSize` olacak biçimde büyütür (saf). */
export function expandToMin(r: ScreenRect, minSize: number): ScreenRect {
  const grow = (start: number, end: number): [number, number] => {
    const pad = Math.max(0, minSize - (end - start)) / 2;
    return [start - pad, end + pad];
  };
  const [left, right] = grow(r.left, r.right);
  const [top, bottom] = grow(r.top, r.bottom);
  return { left, top, right, bottom };
}
