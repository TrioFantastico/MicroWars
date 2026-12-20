import { balance } from '@microwars/shared';

/**
 * Büyücünün saldırı animasyonu zamanlaması (saf, görsel). Animasyon sürekli dönmez; her gerçek
 * atışta (hasar olayı) bir kez oynar: atış karesi olay anına denk gelir, hazırlık kareleri bir
 * sonraki beklenen atıştan hemen önce başlar. Arada birim bekler.
 */
export class CastCycle {
  /** Oynayan animasyonun (varsayılan) başlangıç zamanı; oynamıyorsa null. */
  private startedAt: number | null = null;
  private released = false;
  private windupAt = Infinity;

  constructor(
    private readonly intervalMs: number,
    /** Animasyon başından atış karesine. */
    private readonly releaseMs: number,
    private readonly durationMs: number,
  ) {}

  /** Atış gerçekleşti: animasyon atış karesine oturur, sıradaki hazırlık planlanır. */
  release(now: number): void {
    this.startedAt = now - this.releaseMs;
    this.released = true;
    this.windupAt = this.startedAt + this.intervalMs;
  }

  /** Animasyonun başlangıç zamanı (değişirse baştan oynatılır) ya da null (bekleme/yürüme). */
  update(attacking: boolean, now: number): number | null {
    if (attacking && now >= this.windupAt) {
      this.startedAt = now;
      this.released = false;
      this.windupAt = Infinity;
    }
    if (this.startedAt !== null) {
      const cancelled = !attacking && !this.released;
      if (cancelled || now - this.startedAt >= this.durationMs) this.startedAt = null;
    }
    return this.startedAt;
  }
}

/** Alan hasarlı şampiyonun saldırı aralığı (ms); diğerlerinde undefined (animasyon sürekli). */
export function castIntervalMs(championId: string): number | undefined {
  const champion = balance.champions[championId];
  return champion?.behavior === 'aoe' ? champion.attackInterval * 1000 : undefined;
}
