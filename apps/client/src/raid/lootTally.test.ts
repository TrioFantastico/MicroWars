import { describe, expect, it } from 'vitest';
import type { SimEvent } from '@microwars/shared';
import { floaterText, LootTally } from './lootTally';

const loot = (structureId: string, gold: number, wood = 0): SimEvent => ({
  type: 'loot',
  tick: 1,
  structureId,
  amount: { gold, wood },
});

describe('LootTally', () => {
  it('toplam olaylardan, diğer olaylar yok sayılır', () => {
    const t = new LootTally();
    t.add(loot('a', 1.6));
    t.add(loot('b', 0, 2.5));
    t.add({ type: 'death', tick: 1, unitId: 1 });
    expect(t.total).toEqual({ gold: 1, wood: 2 });
  });

  it('+sayı: yapı başına tam kısım, aralık dolmadan tekrar verilmez, kalan devreder', () => {
    const t = new LootTally();
    t.add(loot('a', 0.6));
    expect(t.takeFloaters(0, 500)).toEqual([]);
    t.add(loot('a', 0.6));
    expect(t.takeFloaters(0, 500)).toEqual([{ structureId: 'a', gold: 1, wood: 0 }]);
    t.add(loot('a', 2));
    expect(t.takeFloaters(100, 500)).toEqual([]);
    expect(t.takeFloaters(500, 500)).toEqual([{ structureId: 'a', gold: 2, wood: 0 }]);
  });

  it('yazı', () => {
    expect(floaterText({ gold: 3, wood: 0 })).toBe('+3 altın');
    expect(floaterText({ gold: 1, wood: 2 })).toBe('+1 altın  +2 odun');
  });
});
