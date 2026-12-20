import { balance, defaultPlacements, type MatchInput } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { createUnits } from './battle/units.js';
import { groupFormation } from './index.js';

const d = balance.battle.unitRadius * 2;
const center = { x: 10, y: 20 };

describe('groupFormation', () => {
  it('takım 0: 2·unitRadius aralıklı, merkezde ortalı ızgara, ilk sıra üstte', () => {
    const p = groupFormation(center, 4, 0, balance);
    expect(p).toHaveLength(4);
    expect(p[0]!.x).toBeCloseTo(center.x - d / 2);
    expect(p[0]!.y).toBeCloseTo(center.y - d / 2);
    expect(p[1]!.x).toBeCloseTo(center.x + d / 2);
    expect(p[1]!.y).toBeCloseTo(center.y - d / 2);
    expect(p[3]!.x).toBeCloseTo(center.x + d / 2);
    expect(p[3]!.y).toBeCloseTo(center.y + d / 2);
  });

  it('son eksik sıra sola yaslanır, tek birim merkezde', () => {
    const p = groupFormation(center, 3, 0, balance);
    expect(p[2]!.x).toBeCloseTo(center.x - d / 2);
    expect(groupFormation(center, 1, 1, balance)).toEqual([center]);
    expect(groupFormation(center, 0, 0, balance)).toEqual([]);
  });

  it('takım 1: aynı sıra ve x, y center.y etrafında aynalı (ilk sıra altta)', () => {
    const a = groupFormation(center, 10, 0, balance);
    const b = groupFormation(center, 10, 1, balance);
    b.forEach((q, i) => {
      expect(q.x).toBeCloseTo(a[i]!.x);
      expect(q.y).toBeCloseTo(2 * center.y - a[i]!.y);
    });
    expect(b[0]!.y).toBeGreaterThan(center.y);
  });

  it('meydan yerleşimi aynı dizilişi kullanır', () => {
    const squad = [{ championId: 'barbar', level: 1 as const }];
    const input: MatchInput = {
      seed: 1,
      arenaId: Object.keys(balance.arenas)[0]!,
      players: [
        { squad, placements: [] },
        { squad, placements: [] },
      ],
    };
    const units = createUnits(input, balance);
    for (const team of [0, 1] as const) {
      const [group] = defaultPlacements(
        { squad, placements: [], team, arenaId: input.arenaId },
        balance,
      );
      const expected = groupFormation(group!, group!.count, team, balance);
      const got = units.filter((u) => u.team === team).map((u) => ({ x: u.x, y: u.y }));
      expect(got).toEqual(expected);
    }
  });
});
