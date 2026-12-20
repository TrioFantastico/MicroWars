/**
 * Sarsıntı hakemi (saf): sarsıntılar toplanmaz, o an en güçlü olan geçerlidir. Güç süre
 * boyunca doğrusal söner; yeni istek ancak kalan güçten büyükse yerini alır.
 */
export class ShakeArbiter {
  private current: { start: number; ms: number; px: number } | null = null;

  /** Kabul edildi mi. */
  request(nowMs: number, ms: number, px: number): boolean {
    if (ms <= 0 || px <= 0 || px <= this.strength(nowMs)) return false;
    this.current = { start: nowMs, ms, px };
    return true;
  }

  /** O anki en büyük kayma (px). */
  strength(nowMs: number): number {
    const c = this.current;
    if (!c) return 0;
    const t = (nowMs - c.start) / c.ms;
    if (t >= 1) {
      this.current = null;
      return 0;
    }
    return c.px * (1 - Math.max(0, t));
  }

  /** Bu karedeki kayma; rand ∈ [0, 1). */
  offset(nowMs: number, rand: () => number): { x: number; y: number } {
    const s = this.strength(nowMs);
    if (s === 0) return { x: 0, y: 0 };
    return { x: (rand() * 2 - 1) * s, y: (rand() * 2 - 1) * s };
  }
}

/** Cihazda "hareketi azalt" açık mı (erişilemezse kapalı sayılır). */
export function prefersReducedMotion(
  matchMedia: ((query: string) => { matches: boolean }) | undefined = typeof window === 'undefined'
    ? undefined
    : window.matchMedia?.bind(window),
): boolean {
  try {
    return matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  } catch {
    return false;
  }
}
