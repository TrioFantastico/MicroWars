import type { Placement, SlotIndex, Team, Vec2 } from '@microwars/shared';
import { isInOwnHalf, type ArenaZones } from '../iso/zones';

/** Arenaya bırakılmış bir grup (dünya koordinatı). */
export interface DraftGroup {
  id: number;
  slot: SlotIndex;
  x: number;
  y: number;
  count: number;
}

/**
 * Yerleşim taslağı; saf ve değişmez. Her işlem yeni taslak döner, geçersiz işlem aynısını.
 * history: her işlemden önceki grup listesi (Geri Al için).
 */
export interface PlacementDraft {
  readonly capacities: readonly number[];
  readonly team: Team;
  readonly arena: ArenaZones;
  readonly groups: readonly DraftGroup[];
  readonly history: readonly (readonly DraftGroup[])[];
  readonly nextId: number;
}

export function createDraft(
  capacities: readonly number[],
  team: Team,
  arena: ArenaZones,
): PlacementDraft {
  return { capacities, team, arena, groups: [], history: [], nextId: 1 };
}

export function placedCount(draft: PlacementDraft, slot: SlotIndex): number {
  return draft.groups.filter((g) => g.slot === slot).reduce((sum, g) => sum + g.count, 0);
}

export function remaining(draft: PlacementDraft, slot: SlotIndex): number {
  return (draft.capacities[slot] ?? 0) - placedCount(draft, slot);
}

/** Bırakma noktası geçerli mi: kendi yarı alan. */
export function canDropAt(draft: PlacementDraft, pos: Vec2): boolean {
  return isInOwnHalf(pos, draft.team, draft.arena);
}

function commit(draft: PlacementDraft, groups: DraftGroup[]): PlacementDraft {
  return { ...draft, groups, history: [...draft.history, draft.groups] };
}

/** Slottan count asker tek grup olarak bırakılır; kalanı aşamaz. */
export function addGroup(
  draft: PlacementDraft,
  slot: SlotIndex,
  pos: Vec2,
  count: number,
): PlacementDraft {
  if (!Number.isInteger(count) || count < 1 || count > remaining(draft, slot)) return draft;
  if (!canDropAt(draft, pos)) return draft;
  const group: DraftGroup = { id: draft.nextId, slot, x: pos.x, y: pos.y, count };
  return { ...commit(draft, [...draft.groups, group]), nextId: draft.nextId + 1 };
}

export function moveGroup(draft: PlacementDraft, id: number, pos: Vec2): PlacementDraft {
  if (!draft.groups.some((g) => g.id === id) || !canDropAt(draft, pos)) return draft;
  return commit(
    draft,
    draft.groups.map((g) => (g.id === id ? { ...g, x: pos.x, y: pos.y } : g)),
  );
}

/** Grubu kaldırır; askerleri slotuna döner. */
export function withdrawGroup(draft: PlacementDraft, id: number): PlacementDraft {
  if (!draft.groups.some((g) => g.id === id)) return draft;
  return commit(
    draft,
    draft.groups.filter((g) => g.id !== id),
  );
}

export function canUndo(draft: PlacementDraft): boolean {
  return draft.history.length > 0;
}

export function undo(draft: PlacementDraft): PlacementDraft {
  const previous = draft.history[draft.history.length - 1];
  if (!previous) return draft;
  return { ...draft, groups: previous, history: draft.history.slice(0, -1) };
}

export function toPlacements(draft: PlacementDraft): Placement[] {
  return draft.groups.map(({ slot, x, y, count }) => ({ slot, x, y, count }));
}

/** Bölme sayısı 1..kalan aralığına sıkıştırılır (kalan 0 ise 0). */
export function clampSplit(count: number, left: number): number {
  if (left < 1) return 0;
  return Math.min(Math.max(Math.round(count), 1), left);
}

/** "Yarısı": kalanın yarısı, yukarı yuvarlı. */
export function halfOf(left: number): number {
  return clampSplit(Math.ceil(left / 2), left);
}

/**
 * Maça dönünce son gönderilen yerleşimden taslak (Geri Al geçmişi boş). Her grup addGroup
 * kurallarından geçer: kendi yarı dışı, bilinmeyen slot veya kapasite aşan grup atlanır.
 */
export function draftFromPlacements(
  capacities: readonly number[],
  team: Team,
  arena: ArenaZones,
  placements: readonly Placement[],
): PlacementDraft {
  let draft = createDraft(capacities, team, arena);
  for (const p of placements) draft = addGroup(draft, p.slot, { x: p.x, y: p.y }, p.count);
  return { ...draft, history: [] };
}
