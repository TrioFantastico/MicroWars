import { balance, type MatchPhase } from '@microwars/shared';
import { MS_PER_SECOND } from '../flow/time';

/** Aşamanın sunucudaki süresi (ms, balance.timings); süresiz aşamalarda null. */
export function phaseDurationMs(phase: MatchPhase, timings = balance.timings): number | null {
  const seconds: Record<MatchPhase, number | null> = {
    waiting: null,
    squad: timings.squadSeconds,
    intro: timings.introSeconds,
    placement: timings.placementSeconds,
    battle: timings.battleMaxSeconds,
    transition: timings.transitionSeconds,
    raid: timings.raidMaxSeconds,
    result: null,
  };
  const value = seconds[phase];
  return value === null ? null : value * MS_PER_SECOND;
}

/**
 * Sunucu saati ile cihaz saati farkı (sunucu - cihaz, ms). Aşama değişimi canlı görüldüğünde
 * sunucu az önce phaseEndsAt = şimdi + süre yazmıştır; buradan fark hesaplanır.
 * Gecikme (yama aralığı + ağ) farka eklenir: sayaç en fazla o kadar geç biter.
 */
export function estimateOffset(phaseEndsAt: number, durationMs: number, localNow: number): number {
  return phaseEndsAt - durationMs - localNow;
}

/** Sunucunun epoch ms zamanını cihaz saatine çevirir. */
export function toLocalTime(serverTime: number, offset: number): number {
  return serverTime - offset;
}

/** Aşama değişimlerini izleyip saat farkını güncel tutar. */
export class ServerClock {
  /** Sunucu - cihaz (ms). Ölçüm yokken 0: saatler aynı varsayılır. */
  offset = 0;

  /**
   * `live`: aşama değişimi bu bağlantıda görüldü (katılırken gelen ilk durum da sayılır:
   * aşama katılımla birlikte değişir). Süresiz aşamalar ve phaseEndsAt 0 ölçüm vermez.
   */
  observe(phase: MatchPhase, phaseEndsAt: number, localNow: number, live: boolean): void {
    const duration = phaseDurationMs(phase);
    if (!live || duration === null || phaseEndsAt <= 0) return;
    this.offset = estimateOffset(phaseEndsAt, duration, localNow);
  }

  /** phaseEndsAt'in cihaz saatindeki karşılığı; 0 (süresiz) için undefined. */
  localEndsAt(phaseEndsAt: number): number | undefined {
    return phaseEndsAt > 0 ? toLocalTime(phaseEndsAt, this.offset) : undefined;
  }
}
