import type { SoundLimit } from './recipes';

/** Aynı anda çalan en fazla ses (84 birimlik savaşta uğultuyu önler). */
export const MAX_VOICES = 12;

/**
 * Ses sınırlayıcı (saf). Her ses kendi penceresinde en fazla limit.max kez çalar;
 * toplamda aynı anda en fazla maxVoices ses. Zaman dışarıdan verilir (ms).
 */
export class SoundLimiter<Id extends string> {
  private readonly recent = new Map<Id, number[]>();
  private voiceEnds: number[] = [];

  constructor(
    private readonly limitOf: (id: Id) => SoundLimit,
    private readonly maxVoices: number = MAX_VOICES,
  ) {}

  /** Çalabilirse kaydeder ve true döner. durationMs: sesin süresi (eşzamanlı sayım için). */
  allow(id: Id, nowMs: number, durationMs: number): boolean {
    const { windowMs, max } = this.limitOf(id);
    const times = (this.recent.get(id) ?? []).filter((t) => nowMs - t < windowMs);
    this.voiceEnds = this.voiceEnds.filter((end) => end > nowMs);
    if (times.length >= max || this.voiceEnds.length >= this.maxVoices) {
      this.recent.set(id, times);
      return false;
    }
    times.push(nowMs);
    this.recent.set(id, times);
    this.voiceEnds.push(nowMs + durationMs);
    return true;
  }
}

/** rand ∈ [0, 1) → ±cents aralığında perde çarpanı. */
export function pitchRatio(rand: number, cents: number): number {
  return 2 ** (((rand * 2 - 1) * cents) / 1200);
}
