import type { UnitStateShape } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { stateToFrame } from './stateFrame';

const unit = (id: number, extra: Partial<UnitStateShape> = {}): UnitStateShape => ({
  id,
  team: 0,
  slot: 1,
  championId: 'barbarian',
  x: 1.5,
  y: 2.5,
  hp: 10,
  maxHp: 20,
  state: 'moving',
  ...extra,
});

describe('stateToFrame', () => {
  it('birimleri id sırasıyla kopyalar; olay ve yapı boş', () => {
    const frame = stateToFrame(42, [unit(3), unit(1, { team: 1, state: 'dead', hp: 0 })]);
    expect(frame.tick).toBe(42);
    expect(frame.units.map((u) => u.id)).toEqual([1, 3]);
    expect(frame.units[0]).toEqual(unit(1, { team: 1, state: 'dead', hp: 0 }));
    expect(frame.events).toEqual([]);
    expect(frame.structures).toEqual([]);
  });

  it('şema nesnesinin fazla alanlarını taşımaz', () => {
    const schemaLike = { ...unit(5), $changes: {} } as UnitStateShape;
    expect(Object.keys(stateToFrame(1, [schemaLike]).units[0]!)).not.toContain('$changes');
  });
});
