export const MS_PER_SECOND = 1000;

/** Bitiş zamanından kalan tam saniye (yukarı yuvarlı, en az 0). */
export function secondsLeft(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / MS_PER_SECOND));
}
