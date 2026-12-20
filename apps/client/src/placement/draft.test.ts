import { balance } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import {
  addGroup,
  canUndo,
  clampSplit,
  createDraft,
  draftFromPlacements,
  halfOf,
  moveGroup,
  remaining,
  toPlacements,
  undo,
  withdrawGroup,
} from './draft';

// Noktalar balance'taki arenadan (şu an 24x40): takım 0 alt yarı, takım 1 üst yarı.
const arena = Object.values(balance.arenas)[0]!;
const { width: W, height: H } = arena;
const own0 = { x: W / 4, y: H - 2 };
const own0b = { x: (3 * W) / 4, y: H - 1 };
const own0c = { x: W / 2, y: H - 3 };
const enemy0 = { x: W / 4, y: 2 };
const neutral = { x: W / 4, y: H / 2 };

function fresh(team: 0 | 1 = 0) {
  return createDraft([10, 6, 2, 8, 10], team, arena);
}

describe('yerleşim taslağı', () => {
  it('grup eklemek slotun kalanını azaltır', () => {
    const d = addGroup(fresh(), 1, own0, 4);
    expect(remaining(d, 1)).toBe(2);
    expect(remaining(d, 0)).toBe(10);
    expect(toPlacements(d)).toEqual([{ slot: 1, ...own0, count: 4 }]);
  });

  it('toplam asker kapasiteyi aşamaz, 0 veya kesirli sayı reddedilir', () => {
    const d = addGroup(fresh(), 2, own0, 2);
    expect(addGroup(d, 2, own0, 1)).toBe(d);
    expect(addGroup(fresh(), 2, own0, 3).groups).toHaveLength(0);
    expect(addGroup(fresh(), 2, own0, 0).groups).toHaveLength(0);
    expect(addGroup(fresh(), 2, own0, 1.5).groups).toHaveLength(0);
  });

  it('yalnızca kendi yarı alana bırakılır; takım 1 üst yarıdır', () => {
    expect(addGroup(fresh(), 0, enemy0, 3).groups).toHaveLength(0);
    expect(addGroup(fresh(), 0, neutral, 3).groups).toHaveLength(0);
    expect(addGroup(fresh(1), 0, enemy0, 3).groups).toHaveLength(1);
    expect(addGroup(fresh(1), 0, own0, 3).groups).toHaveLength(0);
  });

  it('taşıma geçerli noktaya yapılır, geçersizde grup yerinde kalır', () => {
    const d = addGroup(fresh(), 0, own0, 5);
    const id = d.groups[0]!.id;
    expect(moveGroup(d, id, own0b).groups[0]).toMatchObject(own0b);
    expect(moveGroup(d, id, enemy0)).toBe(d);
  });

  it('geri çekilen grubun askerleri slota döner', () => {
    let d = addGroup(fresh(), 3, own0, 5);
    d = addGroup(d, 3, own0c, 3);
    d = withdrawGroup(d, d.groups[0]!.id);
    expect(remaining(d, 3)).toBe(5);
    expect(d.groups).toHaveLength(1);
  });

  it('Geri Al son işlemi geri alır', () => {
    const empty = fresh();
    expect(canUndo(empty)).toBe(false);
    const a = addGroup(empty, 0, own0, 5);
    const b = moveGroup(a, a.groups[0]!.id, own0b);
    const c = withdrawGroup(b, a.groups[0]!.id);
    expect(undo(c).groups).toEqual(b.groups);
    expect(undo(undo(c)).groups).toEqual(a.groups);
    expect(undo(undo(undo(c))).groups).toEqual([]);
    expect(canUndo(undo(undo(undo(c))))).toBe(false);
  });

  it('grup kimlikleri geri almadan sonra da tekrar kullanılmaz', () => {
    const a = addGroup(fresh(), 0, own0, 5);
    const b = addGroup(undo(a), 0, own0, 5);
    expect(b.groups[0]!.id).not.toBe(a.groups[0]!.id);
  });
});

describe('bölme sayısı', () => {
  it('1..kalan aralığına sıkışır', () => {
    expect(clampSplit(0, 6)).toBe(1);
    expect(clampSplit(9, 6)).toBe(6);
    expect(clampSplit(3, 0)).toBe(0);
  });

  it('yarısı yukarı yuvarlanır', () => {
    expect(halfOf(10)).toBe(5);
    expect(halfOf(5)).toBe(3);
    expect(halfOf(1)).toBe(1);
    expect(halfOf(0)).toBe(0);
  });
});

describe('draftFromPlacements', () => {
  it('son gönderilen yerleşim geri gelir, Geri Al geçmişi boş', () => {
    const placements = [
      { slot: 0, x: own0.x, y: own0.y, count: 4 },
      { slot: 1, x: own0b.x, y: own0b.y, count: 6 },
    ];
    const draft = draftFromPlacements([10, 6, 2, 8, 10], 0, arena, placements);
    expect(toPlacements(draft)).toEqual(placements);
    expect(remaining(draft, 0)).toBe(6);
    expect(canUndo(draft)).toBe(false);
  });

  it('geçersiz gruplar atlanır (rakip yarı, kapasite aşımı)', () => {
    const draft = draftFromPlacements([10, 6, 2, 8, 10], 0, arena, [
      { slot: 0, x: enemy0.x, y: enemy0.y, count: 2 },
      { slot: 2, x: own0.x, y: own0.y, count: 3 },
      { slot: 2, x: own0c.x, y: own0c.y, count: 2 },
    ]);
    expect(toPlacements(draft)).toEqual([{ slot: 2, x: own0c.x, y: own0c.y, count: 2 }]);
  });

  it('boş yerleşimde boş taslak', () => {
    expect(toPlacements(draftFromPlacements([10], 1, arena, []))).toEqual([]);
  });
});
