import { balance } from '@microwars/shared';
import { noise, Priority, tone, type Recipe } from '../audio/synth';

/**
 * Meteor ve bina yıkılmasının ses ve görüntü değerleri (tek dosya). Oyun değeri değil;
 * meteor gecikmesi ve yapı boyutları balance'tan okunur.
 */

export type ImpactSoundId = 'meteorFall' | 'meteorImpact' | 'buildingCollapse';

/** Bina yıkılmasında dökülen moloz parçalarının gecikmeleri (ms). */
const DEBRIS_DELAYS_MS = [250, 340, 470, 600, 780, 950] as const;

export const IMPACT_RECIPES: Record<ImpactSoundId, Recipe> = {
  /**
   * Düşen meteor: alçalan ve giderek yükselen ıslık. Süre çalarken meteor gecikmesine
   * esnetilir (çarpma anında biter).
   */
  meteorFall: {
    layers: [
      tone('sine', 1800, 350, 1500, 0.14, 0, true),
      { ...noise('bandpass', 3200, 800, 1500, 0.05), swell: true },
    ],
    limit: { windowMs: 300, max: 2 },
    pitchCents: 40,
    priority: Priority.major,
  },
  /** Çarpma: derin bas vuruşu + sert kısa çatlama + uzun sönen gümbürtü. */
  meteorImpact: {
    layers: [
      tone('sine', 80, 35, 900, 0.9),
      noise('highpass', 2600, 1200, 90, 0.6),
      noise('lowpass', 320, 60, 1500, 0.45),
    ],
    limit: { windowMs: 200, max: 2 },
    pitchCents: 40,
    priority: Priority.major,
  },
  /** Bina yıkılması: taş çatırtısı + derin çöküş + dökülen moloz. Şiddet boyuta göre. */
  buildingCollapse: {
    layers: [
      noise('bandpass', 2800, 1800, 70, 0.35, 0, 1.5),
      noise('bandpass', 2400, 1500, 60, 0.3, 70, 1.5),
      tone('sine', 70, 30, 800, 0.45, 60),
      noise('lowpass', 600, 80, 900, 0.35, 80),
      ...DEBRIS_DELAYS_MS.map((d, i) => noise('bandpass', 3500 - i * 250, 2000, 40, 0.12, d, 2)),
    ],
    limit: { windowMs: 200, max: 2 },
    pitchCents: 80,
    priority: Priority.major,
  },
};

/** Meteor çarpmasından hemen önce diğer seslerin kısılması. */
export const METEOR_DUCK = { leadMs: 120, ms: 400, gain: 0.3 } as const;

export const METEOR_FX = {
  /** Güçlü ama kısa, sönerek. px: en büyük kayma. */
  shake: { ms: 450, px: 9 },
  /** Kısa beyaz parlama (en fazla 80 ms, alfa en fazla 0.35). */
  flash: { ms: 80, alpha: 0.35, color: 0xffffff },
  shock: { ms: 420, width: 4, color: 0xffe2b0, endScale: 1.9 },
  dust: { puffs: 8, spread: 0.8, scale: 2.4, ms: 900 },
  stones: { count: 9, distance: 1.4, height: 46, ms: 650, radius: 3, color: 0x5a4636 },
  /** Zeminde kalan yanık izi: toplam süre ve sondaki solma. */
  scorch: { ms: 4500, fadeMs: 1200, color: 0x1a1410, alpha: 0.5, scale: 0.9 },
} as const;

export const COLLAPSE_FX = {
  /** Şiddet (0-1) en küçük yapıda bu, belediyede 1. */
  minIntensity: 0.5,
  shake: { ms: 250, minPx: 3, maxPx: 7 },
  cloud: { minPuffs: 6, maxPuffs: 13, minSpread: 20, maxSpread: 46, scale: 2.4, ms: 900 },
} as const;

/** Dev adımında çok hafif titreme. */
export const GIANT_STEP_SHAKE = { ms: 90, px: 1 } as const;

const STRUCTURE_SIZES = [
  ...Object.values(balance.buildings),
  ...Object.values(balance.defenses),
].map((s) => s.size.w * s.size.h);
const MAX_AREA = Math.max(1, ...STRUCTURE_SIZES);
const MIN_AREA = Math.min(MAX_AREA, ...STRUCTURE_SIZES);

/** Taban alanına göre yıkılma şiddeti: en küçük yapı minIntensity, en büyüğü (belediye) 1. */
export function collapseIntensity(area: number): number {
  if (MAX_AREA === MIN_AREA) return 1;
  const t = Math.min(1, Math.max(0, (area - MIN_AREA) / (MAX_AREA - MIN_AREA)));
  return COLLAPSE_FX.minIntensity + (1 - COLLAPSE_FX.minIntensity) * t;
}
