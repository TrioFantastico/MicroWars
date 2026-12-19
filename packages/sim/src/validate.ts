import type { Balance, ChampionId, Placement, SquadSlot, Team } from '@microwars/shared';

// İstemciden gelen güvenilmez girdinin kural denetimi. Sınırlar yalnızca balance'tan okunur.

/** value, yalnızca bilinen alanları taşıyan temizlenmiş kopyadır. */
export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

/** Kadro: tam slotCount şampiyon, hepsi tanımlı, aynı şampiyon en fazla maxSameChampion kez. */
export function validateSquad(squad: unknown, balance: Balance): ValidationResult<ChampionId[]> {
  const { slotCount, maxSameChampion } = balance.squad;
  if (!Array.isArray(squad) || squad.length !== slotCount) {
    return fail(`kadro ${slotCount} slot olmalı`);
  }
  const counts = new Map<ChampionId, number>();
  for (const id of squad as unknown[]) {
    if (typeof id !== 'string' || !Object.hasOwn(balance.champions, id)) {
      return fail(`bilinmeyen şampiyon: ${String(id)}`);
    }
    const count = (counts.get(id) ?? 0) + 1;
    if (count > maxSameChampion)
      return fail(`aynı şampiyon en fazla ${maxSameChampion} slot: ${id}`);
    counts.set(id, count);
  }
  return { ok: true, value: [...(squad as ChampionId[])] };
}

export interface PlacementContext {
  squad: readonly SquadSlot[];
  team: Team;
  arenaId: string;
}

/**
 * Yerleşim: her grup oyuncunun yarı alanında (dünya koordinatı, sınırlar dahil) ve slot
 * başına toplam asker kapasiteyi aşmaz. Eksik yerleşim geçerlidir; kalanlar varsayılan sıraya konur.
 */
export function validatePlacements(
  placements: unknown,
  { squad, team, arenaId }: PlacementContext,
  balance: Balance,
): ValidationResult<Placement[]> {
  const arena = balance.arenas[arenaId];
  if (!arena) throw new Error(`bilinmeyen arena: ${arenaId}`);
  if (!Array.isArray(placements)) return fail('yerleşim listesi bekleniyor');

  const halfDepth = (arena.height - arena.neutralDepth) / 2;
  const minY = team === 0 ? arena.height - halfDepth : 0;
  const maxY = minY + halfDepth;
  const placedBySlot = new Map<number, number>();
  const value: Placement[] = [];

  for (const item of placements as unknown[]) {
    if (typeof item !== 'object' || item === null) return fail('geçersiz yerleşim grubu');
    const { slot, x, y, count } = item as Partial<Record<keyof Placement, unknown>>;

    const squadSlot = typeof slot === 'number' ? squad[slot] : undefined;
    if (typeof slot !== 'number' || !squadSlot) return fail(`geçersiz slot: ${String(slot)}`);
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1) {
      return fail(`geçersiz asker sayısı (slot ${slot})`);
    }
    const champion = balance.champions[squadSlot.championId];
    if (!champion) throw new Error(`bilinmeyen şampiyon: ${squadSlot.championId}`);
    const placed = (placedBySlot.get(slot) ?? 0) + count;
    if (placed > champion.capacity) {
      return fail(`slot ${slot} en fazla ${champion.capacity} asker alır`);
    }
    // NaN karşılaştırmaları false döndüğü için koşul "içeride mi" diye sorulur.
    const inside =
      typeof x === 'number' &&
      typeof y === 'number' &&
      x >= 0 &&
      x <= arena.width &&
      y >= minY &&
      y <= maxY;
    if (!inside) return fail(`slot ${slot} kendi yarı alanının dışında`);

    placedBySlot.set(slot, placed);
    value.push({ slot, x, y, count });
  }
  return { ok: true, value };
}
