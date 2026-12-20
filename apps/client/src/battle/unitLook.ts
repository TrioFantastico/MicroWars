/**
 * Kalabalıkta birimleri ayırt etmek için saf görsel kararlar (oyun değeri değil):
 * id'ye göre sabit parlaklık ve animasyon kayması, ekran derinliğine göre hafif kararma.
 */

/** Aynı gruptaki birimlerin parlaklık farkı en fazla ±bu kadar. */
export const MAX_BRIGHTNESS_VARIATION = 0.12;
/** Arenanın en arkasındaki birim bu oranda koyulaşır (öndeki 0). */
export const DEPTH_DARKEN = 0.08;

/** Tamsayı id'den 32 bit karışık değer (her istemcide aynı). */
export function hashId(id: number): number {
  let h = Math.imul(id | 0, 0x9e3779b1) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** id'ye göre sabit parlaklık çarpanı: [1 − 0.12, 1 + 0.12]. */
export function idBrightness(id: number): number {
  const unit = (hashId(id) % 10_000) / 9_999;
  return 1 + (unit * 2 - 1) * MAX_BRIGHTNESS_VARIATION;
}

/** Döngülü animasyonun id'ye göre başlangıç karesi (0..frames-1). */
export function animStartFrame(id: number, frames: number): number {
  if (frames <= 1) return 0;
  // Parlaklıktan bağımsız olsun diye karışık değerin üst bitleri.
  return (hashId(id) >>> 16) % frames;
}

/** Ekran y'ye göre gölgelendirme: aralığın tepesinde 1 − DEPTH_DARKEN, dibinde 1. */
export function depthShade(screenY: number, top: number, bottom: number): number {
  const span = bottom - top;
  if (span <= 0) return 1;
  const back = Math.min(1, Math.max(0, (bottom - screenY) / span));
  return 1 - DEPTH_DARKEN * back;
}

export interface BrightnessTint {
  /** multiply: koyulaştırır; screen: açar. */
  mode: 'multiply' | 'screen';
  tint: number;
}

function gray(v: number): number {
  const c = Math.round(Math.min(1, Math.max(0, v)) * 255);
  return (c << 16) | (c << 8) | c;
}

/**
 * Parlaklık çarpanını Phaser tint'ine çevirir. 1'den küçükse gri ile çarpma; büyükse screen
 * (orta ton 0.5 → 0.5·f olacak şekilde gri = f − 1). Koyu kontur screen'de az açılır.
 */
export function brightnessTint(factor: number): BrightnessTint {
  if (factor <= 1) return { mode: 'multiply', tint: gray(factor) };
  return { mode: 'screen', tint: gray(factor - 1) };
}

/** Renk kanallarını çarpanla ölçekler (maske tint'i için). */
export function scaleColor(color: number, factor: number): number {
  const f = Math.min(1, Math.max(0, factor));
  const r = Math.round(((color >> 16) & 0xff) * f);
  const g = Math.round(((color >> 8) & 0xff) * f);
  const b = Math.round((color & 0xff) * f);
  return (r << 16) | (g << 8) | b;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * RGBA piksellerine 1 px kontur ekler: saydam olup 8 komşusundan biri opak olan piksel konturun
 * rengini alır. Komşuluk kare dikdörtgeninin içinde kalır (atlasta yan karelere taşmaz).
 * Yeni dizi döndürür; girdi değişmez.
 */
export function outlineRgba(
  src: Uint8ClampedArray,
  width: number,
  rects: readonly Rect[],
  color: { r: number; g: number; b: number; a: number },
  alphaThreshold = 128,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src);
  const opaque = (x: number, y: number): boolean => src[(y * width + x) * 4 + 3]! >= alphaThreshold;
  for (const rect of rects) {
    const x1 = rect.x + rect.w - 1;
    const y1 = rect.y + rect.h - 1;
    for (let y = rect.y; y <= y1; y++) {
      for (let x = rect.x; x <= x1; x++) {
        const i = (y * width + x) * 4;
        if (src[i + 3]! > 0) continue;
        let edge = false;
        for (let dy = -1; dy <= 1 && !edge; dy++) {
          const ny = y + dy;
          if (ny < rect.y || ny > y1) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            if ((dx === 0 && dy === 0) || nx < rect.x || nx > x1) continue;
            if (opaque(nx, ny)) {
              edge = true;
              break;
            }
          }
        }
        if (edge) {
          out[i] = color.r;
          out[i + 1] = color.g;
          out[i + 2] = color.b;
          out[i + 3] = color.a;
        }
      }
    }
  }
  return out;
}

/** Geliştirmede `?olcek=0.7` ile sprite ölçeği; geçersiz/yoksa varsayılan. */
export function spriteScaleFromQuery(
  search: string,
  dev: boolean,
  fallback: number,
  range: { min: number; max: number } = { min: 0.3, max: 2 },
): number {
  if (!dev) return fallback;
  const raw = new URLSearchParams(search).get('olcek');
  if (raw === null) return fallback;
  const v = Number(raw.replace(',', '.'));
  return Number.isFinite(v) && v >= range.min && v <= range.max ? v : fallback;
}
