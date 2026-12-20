import type { Resources, SimEvent } from '@microwars/shared';

/** Yapının üstünde uçacak tam sayı ganimet. */
export interface LootFloater {
  structureId: string;
  gold: number;
  wood: number;
}

type Amount = { gold: number; wood: number };

/**
 * Canlı ganimet sayacı (saf, görsel): sim'in 'loot' olaylarını toplar. Olaylar her tick küçük
 * kesirler olabilir; yapı başına biriken tam kısım en sık intervalMs'de bir +sayı olarak verilir.
 * Kesin değer bu değil, RaidResult.loot'tur.
 */
export class LootTally {
  private readonly sum: Amount = { gold: 0, wood: 0 };
  private readonly pending = new Map<string, Amount>();
  private readonly shownAt = new Map<string, number>();

  /** Şimdiye kadarki ganimet (aşağı yuvarlanmış). */
  get total(): Resources {
    return { gold: Math.floor(this.sum.gold), wood: Math.floor(this.sum.wood) };
  }

  add(event: SimEvent): void {
    if (event.type !== 'loot') return;
    this.sum.gold += event.amount.gold;
    this.sum.wood += event.amount.wood;
    const p = this.pending.get(event.structureId) ?? { gold: 0, wood: 0 };
    p.gold += event.amount.gold;
    p.wood += event.amount.wood;
    this.pending.set(event.structureId, p);
  }

  /** Gösterilme zamanı gelmiş +sayılar; kesirli kalan bir sonrakine devreder. */
  takeFloaters(now: number, intervalMs: number): LootFloater[] {
    const out: LootFloater[] = [];
    for (const [structureId, p] of this.pending) {
      const gold = Math.floor(p.gold);
      const wood = Math.floor(p.wood);
      if (gold + wood <= 0) continue;
      const last = this.shownAt.get(structureId);
      if (last !== undefined && now - last < intervalMs) continue;
      p.gold -= gold;
      p.wood -= wood;
      this.shownAt.set(structureId, now);
      out.push({ structureId, gold, wood });
    }
    return out;
  }
}

/** "+12 altın  +3 odun" (sıfır olanlar yazılmaz). */
export function floaterText(f: Pick<LootFloater, 'gold' | 'wood'>): string {
  const parts: string[] = [];
  if (f.gold > 0) parts.push(`+${f.gold} altın`);
  if (f.wood > 0) parts.push(`+${f.wood} odun`);
  return parts.join('  ');
}
