import type { Priority, SoundLimit } from './synth';

/** Aynı anda çalan en fazla ses, döngüler dahil (84 birimlik savaşta uğultuyu önler). */
export const MAX_VOICES = 7;

/**
 * Önceliğe göre sesin çalabileceği doluluk: eşzamanlı ses sayısı maxVoices × oran altındaysa
 * çalar. Kalabalıkta önce adımlar (0), sonra atış/vuruş (1), sonra nidalar (2) kısılır;
 * major (3: meteor, bina, arayüz) her zaman çalar.
 */
const PRIORITY_SHARE: Record<Priority, number> = { 0: 0.4, 1: 0.75, 2: 1, 3: Infinity };

export interface LimitRule extends SoundLimit {
  priority: Priority;
}

/**
 * Ses sınırlayıcı (saf). Her ses kendi penceresinde en fazla limit.max kez çalar;
 * eşzamanlı ses sınırı önceliğe göre. Zaman dışarıdan verilir (ms).
 */
export class SoundLimiter<Id extends string> {
  private readonly recent = new Map<Id, number[]>();
  private voiceEnds: number[] = [];

  constructor(
    private readonly ruleOf: (id: Id) => LimitRule,
    private readonly maxVoices: number = MAX_VOICES,
  ) {}

  /** Bu öncelikte yeni bir sese yer var mı. loops: o an çalan döngüler (onlar da ses sayılır). */
  hasRoom(priority: Priority, nowMs: number, loops = 0): boolean {
    this.voiceEnds = this.voiceEnds.filter((end) => end > nowMs);
    return this.voiceEnds.length + loops < this.maxVoices * PRIORITY_SHARE[priority];
  }

  /** Çalabilirse kaydeder ve true döner. durationMs: sesin süresi (eşzamanlı sayım için). */
  allow(id: Id, nowMs: number, durationMs: number, loops = 0): boolean {
    const { windowMs, max, priority } = this.ruleOf(id);
    const times = (this.recent.get(id) ?? []).filter((t) => nowMs - t < windowMs);
    if (times.length >= max || !this.hasRoom(priority, nowMs, loops)) {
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

/** Ekran x'inden hafif sol-sağ dağılım: kenarlarda en fazla ±max. */
export function panForX(x: number, width: number, max: number): number {
  if (!(width > 0)) return 0;
  const t = (x / width) * 2 - 1;
  return Math.max(-1, Math.min(1, t)) * max;
}
