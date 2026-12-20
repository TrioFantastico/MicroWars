/**
 * Savaş atmosferi değerleri (görsel/işitsel sabit, oyun değeri değil).
 * battle_loop kısık çalar; yaşayan sayısı en kalabalık andan azaldıkça kısılır.
 */
export const AMBIENCE = { gain: 0.18, minRatio: 0.35, fadeOutS: 2.5 } as const;

/** Goblin koşu döngüsü: bu kadar yürüyen birimde tam düzey. */
export const RUN_LOOP = { gain: 0.5, fullAt: 6, fadeOutS: 0.35 } as const;

/** Yaşayan / en yüksek → battle_loop düzeyi (hiç yaşayan yoksa 0). */
export function ambienceGain(alive: number, peak: number): number {
  if (!(peak > 0) || alive <= 0) return 0;
  const ratio = Math.min(1, alive / peak);
  return AMBIENCE.gain * (AMBIENCE.minRatio + (1 - AMBIENCE.minRatio) * ratio);
}

/** Yürüyen birim sayısı → koşu döngüsü düzeyi (kalabalık grup biraz daha yüksek). */
export function runLoopGain(moving: number): number {
  if (moving <= 0) return 0;
  return RUN_LOOP.gain * Math.min(1, Math.sqrt(moving / RUN_LOOP.fullAt));
}
