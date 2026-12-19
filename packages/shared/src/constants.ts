/** Simülasyon sabit adımı: 1 tick = 50 ms (20 tick/sn). */
export const TICK_MS = 50;
export const TICKS_PER_SECOND = 1000 / TICK_MS;

/** Sunucunun istemcilere durum gönderme sıklığı (Hz). */
export const STATE_PATCH_HZ = 10;

/** Saniyeyi tick sayısına çevirir (en yakına yuvarlar, en az 1). */
export function secondsToTicks(seconds: number): number {
  return Math.max(1, Math.round(seconds * TICKS_PER_SECOND));
}
