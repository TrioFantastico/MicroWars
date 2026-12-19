import type { FrameUnit, Team } from '@microwars/shared';

export interface TeamSummary {
  /** Slot başına yaşayan asker sayısı. */
  alive: number[];
  /** Toplam can / toplam azami can (0-1); yalnızca gösterim. */
  hpRatio: number;
}

/** Bir takımın karedeki durumu (alt şerit için). Kural değil, karedeki değerlerin toplamı. */
export function teamSummary(
  units: readonly FrameUnit[],
  team: Team,
  slotCount: number,
): TeamSummary {
  const alive = new Array<number>(slotCount).fill(0);
  let hp = 0;
  let maxHp = 0;
  for (const u of units) {
    if (u.team !== team) continue;
    maxHp += u.maxHp;
    if (u.state === 'dead') continue;
    hp += u.hp;
    if (u.slot < slotCount) alive[u.slot]! += 1;
  }
  return { alive, hpRatio: maxHp > 0 ? hp / maxHp : 0 };
}
