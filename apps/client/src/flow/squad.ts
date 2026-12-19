import type { ChampionId } from '@microwars/shared';

/** Kadro seçimi kuralları; değerler balance.squad'dan gelir. */
export interface SquadRules {
  slotCount: number;
  maxSameChampion: number;
}

/** Boş slot `null`. */
export type SquadDraft = readonly (ChampionId | null)[];

export function emptyDraft(rules: SquadRules): SquadDraft {
  return Array.from({ length: rules.slotCount }, () => null);
}

export function countOf(draft: SquadDraft, championId: ChampionId): number {
  return draft.filter((id) => id === championId).length;
}

export function canAdd(draft: SquadDraft, championId: ChampionId, rules: SquadRules): boolean {
  return draft.includes(null) && countOf(draft, championId) < rules.maxSameChampion;
}

/** Şampiyonu ilk boş slota koyar; eklenemiyorsa aynı taslağı döner. */
export function addToDraft(
  draft: SquadDraft,
  championId: ChampionId,
  rules: SquadRules,
): SquadDraft {
  if (!canAdd(draft, championId, rules)) return draft;
  const next = [...draft];
  next[next.indexOf(null)] = championId;
  return next;
}

export function clearSlot(draft: SquadDraft, slot: number): SquadDraft {
  if (slot < 0 || slot >= draft.length) return draft;
  const next = [...draft];
  next[slot] = null;
  return next;
}

export function isComplete(draft: SquadDraft): draft is readonly ChampionId[] {
  return draft.every((id) => id !== null);
}
