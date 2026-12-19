import type { FrameUnit, Team } from '@microwars/shared';

export interface TeamSummary {
  /** Slot başına yaşayan asker sayısı. */
  alive: number[];
  /**
   * Slot oranlarının ortalaması (0-1): her slotta kalan toplam can / başlangıç toplam canı.
   * Süre dolunca zafer kuralının topladığı oranlarla aynı ölçü; yalnızca gösterim.
   */
  hpRatio: number;
}

/** Slot başına başlangıç toplam canı; ilk kareden bir kez alınır, sonra saklanır. */
export function slotStartHp(units: readonly FrameUnit[], team: Team, slotCount: number): number[] {
  const start = new Array<number>(slotCount).fill(0);
  for (const u of units) {
    if (u.team === team && u.slot < slotCount) start[u.slot]! += u.hp;
  }
  return start;
}

/**
 * Bir takımın karedeki durumu (alt şerit için). Ölen birim kareden çıksa da oran,
 * saklanan başlangıç canına göre doğru kalır. Başlangıç canı 0 olan slot 0 sayılır.
 */
export function teamSummary(
  units: readonly FrameUnit[],
  team: Team,
  startHp: readonly number[],
): TeamSummary {
  const slotCount = startHp.length;
  const alive = new Array<number>(slotCount).fill(0);
  const hp = new Array<number>(slotCount).fill(0);
  for (const u of units) {
    if (u.team !== team || u.state === 'dead' || u.slot >= slotCount) continue;
    alive[u.slot]! += 1;
    hp[u.slot]! += u.hp;
  }
  let sum = 0;
  startHp.forEach((start, slot) => {
    if (start > 0) sum += hp[slot]! / start;
  });
  return { alive, hpRatio: slotCount > 0 ? sum / slotCount : 0 };
}
