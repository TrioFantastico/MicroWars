import type { Balance, Behavior } from '../balance/schema.js';
import type { Placement, SquadSlot, Team } from '../types/sim.js';

/** Varsayılan sıra; 0 = en ön (tarafsız şeride en yakın). Yeni davranış eklenince burası da güncellenir. */
export const DEFAULT_ROW_BY_BEHAVIOR: Record<Behavior, number> = {
  tank: 0,
  melee: 1,
  raider: 2,
  aoe: 2,
  ranged: 2,
};
const ROW_COUNT = 3;

export interface DefaultPlacementInput {
  squad: readonly SquadSlot[];
  /** Oyuncunun kendi yaptığı yerleşimler; yalnızca kalan askerler varsayılan sıraya konur. */
  placements: readonly Placement[];
  team: Team;
  arenaId: string;
}

/**
 * Yerleşmeyen askerleri varsayılan sıraya koyar (saf ve deterministik: yalnızca + - * /).
 * Her slotun kalan askerleri tek grup olur. Sıralar oyuncunun yarı alanının derinliğini
 * eşit bantlara böler, gruplar her sırada genişlik boyunca eşit aralıkla ortalanır.
 * Takım 0 alt yarı (y büyük), takım 1 üst yarı; takım 1 için y aynalanır.
 */
export function defaultPlacements(input: DefaultPlacementInput, balance: Balance): Placement[] {
  const arena = balance.arenas[input.arenaId];
  if (!arena) throw new Error(`bilinmeyen arena: ${input.arenaId}`);

  const placedBySlot = new Map<number, number>();
  for (const p of input.placements) {
    placedBySlot.set(p.slot, (placedBySlot.get(p.slot) ?? 0) + p.count);
  }

  const rows: { slot: number; count: number }[][] = Array.from({ length: ROW_COUNT }, () => []);
  input.squad.forEach(({ championId }, slot) => {
    const champion = balance.champions[championId];
    if (!champion) throw new Error(`bilinmeyen şampiyon: ${championId}`);
    const remaining = champion.capacity - (placedBySlot.get(slot) ?? 0);
    if (remaining > 0)
      rows[DEFAULT_ROW_BY_BEHAVIOR[champion.behavior]]!.push({ slot, count: remaining });
  });

  const frontY = (arena.height + arena.neutralDepth) / 2;
  const halfDepth = (arena.height - arena.neutralDepth) / 2;
  const result: Placement[] = [];
  rows.forEach((groups, row) => {
    const bottomHalfY = frontY + (halfDepth * (row + 0.5)) / ROW_COUNT;
    const y = input.team === 0 ? bottomHalfY : arena.height - bottomHalfY;
    groups.forEach((group, i) => {
      result.push({
        slot: group.slot,
        x: (arena.width * (i + 0.5)) / groups.length,
        y,
        count: group.count,
      });
    });
  });
  return result.sort((a, b) => a.slot - b.slot);
}
