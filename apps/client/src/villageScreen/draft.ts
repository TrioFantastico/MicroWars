import {
  balance,
  type Level,
  type Vec2,
  type VillageLayout,
  type VillageStructure,
} from '@microwars/shared';
import { validateVillage, type ValidationResult } from '@microwars/sim';
import type { PutVillageBody } from './api';

/**
 * Köy ekranının taşıma taslağı (saf). Kayıtlı köyden başlar; yalnız savunmalar taşınır, konum
 * tabanı tam sayı karolara oturacak biçimde (merkez = sol üst karo + boyut / 2) yuvarlanır.
 */
export interface VillageDraft {
  readonly saved: VillageLayout;
  readonly structures: readonly VillageStructure[];
  /** Geri alma yığını: her hareketten önceki konum. */
  readonly history: readonly { id: string; x: number; y: number }[];
}

/** Yapının balance'taki taban boyutu (StructureView Phaser'a bağlı olduğundan burada saf kopya). */
function sizeOf(type: string): { w: number; h: number } {
  return balance.buildings[type]?.size ?? balance.defenses[type]?.size ?? { w: 1, h: 1 };
}

export const isDefenseType = (type: string): boolean => Object.hasOwn(balance.defenses, type);

export function createDraft(saved: VillageLayout): VillageDraft {
  return { saved, structures: saved.structures, history: [] };
}

/** Merkezi, tabanı köy içindeki tam sayı karolara oturacak en yakın konuma çeker. */
export function snapToTile(p: Vec2, type: string, village: VillageLayout): Vec2 {
  const { w, h } = sizeOf(type);
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), Math.max(max, 0));
  const left = clamp(Math.round(p.x - w / 2), village.width - w);
  const top = clamp(Math.round(p.y - h / 2), village.height - h);
  return { x: left + w / 2, y: top + h / 2 };
}

/** Savunmayı karoya oturtup taşır; sabit bina, bilinmeyen id veya aynı konum taslağı değiştirmez. */
export function moveDefense(draft: VillageDraft, id: string, p: Vec2): VillageDraft {
  const current = draft.structures.find((s) => s.id === id);
  if (!current || !isDefenseType(current.type)) return draft;
  const { x, y } = snapToTile(p, current.type, draft.saved);
  if (x === current.x && y === current.y) return draft;
  return {
    ...draft,
    structures: draft.structures.map((s) => (s.id === id ? { ...s, x, y } : s)),
    history: [...draft.history, { id, x: current.x, y: current.y }],
  };
}

/** Son hareketi geri alır. */
export function undo(draft: VillageDraft): VillageDraft {
  const last = draft.history.at(-1);
  if (!last) return draft;
  return {
    ...draft,
    structures: draft.structures.map((s) =>
      s.id === last.id ? { ...s, x: last.x, y: last.y } : s,
    ),
    history: draft.history.slice(0, -1),
  };
}

export function reset(draft: VillageDraft): VillageDraft {
  return createDraft(draft.saved);
}

/** Kayıttan farklı konumda yapı var mı (taşıyıp geri getirmek değişiklik sayılmaz). */
export function isDirty(draft: VillageDraft): boolean {
  return draft.structures.some((s) => {
    const saved = draft.saved.structures.find((o) => o.id === s.id);
    return !saved || saved.x !== s.x || saved.y !== s.y;
  });
}

/** İstemcide sim'in köy doğrulaması; sahip olunan seviyeler kayıtlı köyden. */
export function validateDraft(draft: VillageDraft): ValidationResult<VillageLayout> {
  const ownedLevels: Record<string, Level> = {};
  for (const s of draft.saved.structures) {
    if (isDefenseType(s.type)) ownedLevels[s.id] = s.level ?? 1;
  }
  return validateVillage(
    { width: draft.saved.width, height: draft.saved.height, structures: draft.structures },
    { ownedLevels },
    balance,
  );
}

/** PUT /me/village gövdesi: tüm savunmalar (seviyesiz), sabit binalar yok. */
export function toPutBody(draft: VillageDraft): PutVillageBody {
  return {
    defenses: draft.structures
      .filter((s) => isDefenseType(s.type))
      .map(({ id, type, x, y }) => ({ id, type, x, y })),
  };
}

/** Köy noktasındaki yapı (taban dikdörtgeni, kenar dahil); yoksa undefined. */
export function structureAt(draft: VillageDraft, p: Vec2): VillageStructure | undefined {
  return draft.structures.find((s) => inFootprint(s, p));
}

/** Köy noktası yapının taban karesinde mi (kenarlar dahil). */
export function inFootprint(s: VillageStructure, p: Vec2): boolean {
  const { w, h } = sizeOf(s.type);
  return Math.abs(p.x - s.x) <= w / 2 && Math.abs(p.y - s.y) <= h / 2;
}
