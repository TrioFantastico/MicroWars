import { describe, expect, it } from 'vitest';
import type { FrameUnit } from '@microwars/shared';
import { teamSummary } from './summary';

const u = (id: number, team: 0 | 1, slot: number, hp: number, dead = false): FrameUnit => ({
  id,
  team,
  slot,
  championId: 'barbar',
  x: 0,
  y: 0,
  hp,
  maxHp: 100,
  state: dead ? 'dead' : 'idle',
});

describe('teamSummary', () => {
  it('slot başına yaşayanları ve toplam can oranını verir', () => {
    const units = [u(1, 0, 0, 100), u(2, 0, 0, 0, true), u(3, 0, 2, 50), u(4, 1, 0, 100)];
    expect(teamSummary(units, 0, 3)).toEqual({ alive: [1, 0, 1], hpRatio: 150 / 300 });
    expect(teamSummary(units, 1, 3)).toEqual({ alive: [1, 0, 0], hpRatio: 1 });
  });

  it('birim yoksa oran 0', () => {
    expect(teamSummary([], 0, 2)).toEqual({ alive: [0, 0], hpRatio: 0 });
  });
});
