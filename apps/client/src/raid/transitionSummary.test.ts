import { describe, expect, it } from 'vitest';
import type { TransitionResult } from '@microwars/shared';
import { transitionRows } from './transitionSummary';

describe('transitionRows', () => {
  it('sağ kalan, dönen ve can oranını slot başına verir', () => {
    const result: TransitionResult = {
      team: 0,
      slots: [
        {
          slot: 0,
          championId: 'barbar',
          level: 1,
          units: [
            { hp: 100, maxHp: 200 },
            { hp: 200, maxHp: 200 },
            { hp: 80, maxHp: 200 },
          ],
          revived: 1,
        },
        { slot: 1, championId: 'okcu', level: 1, units: [], revived: 0 },
      ],
    };
    const rows = transitionRows(result);
    expect(rows[0]).toEqual({
      slot: 0,
      championId: 'barbar',
      survivors: 2,
      revived: 1,
      hpRatio: 380 / 600,
    });
    expect(rows[1]).toMatchObject({ survivors: 0, revived: 0, hpRatio: 0 });
  });
});
