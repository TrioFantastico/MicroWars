import { describe, expect, it } from 'vitest';
import { balance, type VillageLayout } from '@microwars/shared';
import {
  createDraft,
  isDirty,
  moveDefense,
  reset,
  snapToTile,
  structureAt,
  toPutBody,
  undo,
  validateDraft,
} from './draft';

const { village: config } = balance;
const SAVED: VillageLayout = {
  width: config.width,
  height: config.height,
  structures: [
    ...config.buildings.map((b) => ({ ...b })),
    ...config.defaultDefenses.map((d) => ({ ...d, level: 1 })),
  ],
};
const TOWER = config.defaultDefenses.find((d) => d.type === 'okcu_kulesi')!;
const BUILDING = config.buildings[0]!;
const posOf = (draft: ReturnType<typeof createDraft>, id: string) => {
  const s = draft.structures.find((o) => o.id === id)!;
  return { x: s.x, y: s.y };
};

describe('köy taslağı', () => {
  it('kayıttan başlar: değişmemiş ve geçerli', () => {
    const draft = createDraft(SAVED);
    expect(isDirty(draft)).toBe(false);
    expect(validateDraft(draft).ok).toBe(true);
  });

  it('savunma tam sayı karoya oturarak taşınır, sabit bina taşınmaz', () => {
    const draft = createDraft(SAVED);
    const moved = moveDefense(draft, TOWER.id, { x: 25.3, y: 2.6 });
    expect(posOf(moved, TOWER.id)).toEqual({ x: 25, y: 3 });
    expect(isDirty(moved)).toBe(true);
    expect(moveDefense(draft, BUILDING.id, { x: 5, y: 5 })).toBe(draft);
    expect(moveDefense(draft, 'yok', { x: 5, y: 5 })).toBe(draft);
    expect(moveDefense(draft, TOWER.id, { x: TOWER.x, y: TOWER.y })).toBe(draft);
  });

  it('karoya oturtma köy sınırına kırpar', () => {
    expect(snapToTile({ x: -5, y: 100 }, 'okcu_kulesi', SAVED)).toEqual({
      x: 1,
      y: config.height - 1,
    });
    expect(snapToTile({ x: 10.5, y: 10.5 }, 'altin_madeni', SAVED)).toEqual({ x: 10.5, y: 10.5 });
  });

  it('geri al son hareketi, sıfırla hepsini geri alır', () => {
    const a = moveDefense(createDraft(SAVED), TOWER.id, { x: 25, y: 3 });
    const b = moveDefense(a, TOWER.id, { x: 25, y: 17 });
    expect(posOf(undo(b), TOWER.id)).toEqual({ x: 25, y: 3 });
    const back = undo(undo(b));
    expect(posOf(back, TOWER.id)).toEqual({ x: TOWER.x, y: TOWER.y });
    expect(isDirty(back)).toBe(false);
    expect(undo(back)).toBe(back);
    const cleared = reset(b);
    expect(isDirty(cleared)).toBe(false);
    expect(cleared.history).toEqual([]);
  });

  it('geçersiz konumda validateVillage nedeni döner', () => {
    const onLane = moveDefense(createDraft(SAVED), TOWER.id, { x: 1, y: 3 });
    expect(validateDraft(onLane)).toEqual({
      ok: false,
      error: `giriş şeridine yapı konamaz: ${TOWER.id}`,
    });
    const onBuilding = moveDefense(createDraft(SAVED), TOWER.id, { x: BUILDING.x, y: BUILDING.y });
    const result = validateDraft(onBuilding);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain('çakışıyor');
  });

  it('PUT gövdesi tüm savunmaları seviyesiz taşır, sabit binaları taşımaz', () => {
    const moved = moveDefense(createDraft(SAVED), TOWER.id, { x: 25, y: 3 });
    expect(toPutBody(moved)).toEqual({
      defenses: config.defaultDefenses.map(({ id, type, x, y }) =>
        id === TOWER.id ? { id, type, x: 25, y: 3 } : { id, type, x, y },
      ),
    });
  });

  it('noktadaki yapı taban dikdörtgeninden bulunur', () => {
    const draft = createDraft(SAVED);
    expect(structureAt(draft, { x: TOWER.x + 0.9, y: TOWER.y - 0.9 })?.id).toBe(TOWER.id);
    expect(structureAt(draft, { x: 0.5, y: 0.5 })).toBeUndefined();
  });
});
