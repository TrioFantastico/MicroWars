import { describe, expect, it } from 'vitest';
import {
  applyLevel,
  balance,
  type Balance,
  type BattleResult,
  type Level,
  type MatchInput,
  type SlotSurvivors,
} from '@microwars/shared';
import { runBattle } from './battle/run.js';
import { stableHash } from './hash.js';
import { transition } from './transition.js';

/** Oranlar elle sabitlenir ki yuvarlama ve iyileşme açıkça denetlensin. */
function testBalance(): Balance {
  const b = JSON.parse(JSON.stringify(balance)) as Balance;
  b.transition = { healMissingHpRatio: 0.3, reviveDeadRatio: 0.25, reviveHpRatio: 0.4 };
  return b;
}

function maxHpOf(b: Balance, championId: string, level: Level = 1): number {
  const stats = b.champions[championId];
  if (!stats) throw new Error(championId);
  return applyLevel(stats, level, b).hp;
}

function slot(partial: Partial<SlotSurvivors> & Pick<SlotSurvivors, 'championId'>): SlotSurvivors {
  return { slot: 0, level: 1, startCount: 0, dead: 0, survivors: [], ...partial };
}

function result(winner: 0 | 1, team0: SlotSurvivors[], team1: SlotSurvivors[]): BattleResult {
  return { winner, reason: 'elimination', endTick: 100, slots: [team0, team1] };
}

describe('geçiş', () => {
  const b = testBalance();
  const barbarHp = maxHpOf(b, 'barbar');

  it('sağ kalanlar eksik canlarının %30unu iyileştirir', () => {
    const out = transition(
      result(
        0,
        [
          slot({
            championId: 'barbar',
            startCount: 3,
            survivors: [
              { hp: 100, maxHp: barbarHp },
              { hp: barbarHp, maxHp: barbarHp },
              { hp: 1, maxHp: barbarHp },
            ],
          }),
        ],
        [],
      ),
      b,
    );
    expect(out.slots[0]?.units).toEqual([
      { hp: 100 + (barbarHp - 100) * 0.3, maxHp: barbarHp },
      { hp: barbarHp, maxHp: barbarHp },
      { hp: 1 + (barbarHp - 1) * 0.3, maxHp: barbarHp },
    ]);
    expect(out.slots[0]?.revived).toBe(0);
  });

  it('her slotta ölenlerin %25i aşağı yuvarlanarak döner', () => {
    const cases: [dead: number, revived: number][] = [
      [0, 0],
      [3, 0],
      [4, 1],
      [7, 1],
      [8, 2],
      [10, 2],
    ];
    for (const [dead, revived] of cases) {
      const out = transition(
        result(0, [slot({ championId: 'barbar', startCount: dead, dead })], []),
        b,
      );
      expect(out.slots[0]?.revived, `ölen ${dead}`).toBe(revived);
      expect(out.slots[0]?.units).toHaveLength(revived);
    }
  });

  it('dönenler azami canın %40ıyla gelir ve ayrıca iyileşmez', () => {
    const out = transition(
      result(
        0,
        [
          slot({
            championId: 'barbar',
            startCount: 9,
            dead: 8,
            survivors: [{ hp: 50, maxHp: barbarHp }],
          }),
        ],
        [],
      ),
      b,
    );
    const units = out.slots[0]?.units ?? [];
    expect(units).toHaveLength(3);
    expect(units[0]).toEqual({ hp: 50 + (barbarHp - 50) * 0.3, maxHp: barbarHp });
    expect(units.slice(1)).toEqual([
      { hp: barbarHp * 0.4, maxHp: barbarHp },
      { hp: barbarHp * 0.4, maxHp: barbarHp },
    ]);
  });

  it('seviye taşınır; dönenlerin azami canı seviyeye göre', () => {
    const level3Hp = maxHpOf(b, 'okcu', 3);
    expect(level3Hp).toBeGreaterThan(maxHpOf(b, 'okcu', 1));
    const out = transition(
      result(0, [slot({ championId: 'okcu', level: 3, startCount: 4, dead: 4 })], []),
      b,
    );
    expect(out.slots[0]).toEqual({
      slot: 0,
      championId: 'okcu',
      level: 3,
      units: [{ hp: level3Hp * 0.4, maxHp: level3Hp }],
      revived: 1,
    });
  });

  it('yalnız kazanana uygulanır; slot sırası ve numarası korunur', () => {
    const loser = [slot({ championId: 'dev', startCount: 4, dead: 4 })];
    const winner = [
      slot({ slot: 0, championId: 'barbar', startCount: 4, dead: 4 }),
      slot({ slot: 2, championId: 'goblin', startCount: 1, survivors: [{ hp: 10, maxHp: 85 }] }),
    ];
    const out = transition(result(1, loser, winner), b);
    expect(out.team).toBe(1);
    expect(out.slots.map((s) => [s.slot, s.championId])).toEqual([
      [0, 'barbar'],
      [2, 'goblin'],
    ]);
  });

  it('girdiyi değiştirmez', () => {
    const input = result(
      0,
      [slot({ championId: 'barbar', startCount: 6, dead: 4, survivors: [{ hp: 9, maxHp: 180 }] })],
      [],
    );
    const before = JSON.stringify(input);
    transition(input, b);
    expect(JSON.stringify(input)).toBe(before);
  });

  it('gerçek savaş sonucunda oranlar balance.transitiondan okunur ve sonuç deterministiktir', () => {
    const match: MatchInput = {
      seed: 1,
      arenaId: 'acik_ova',
      players: [
        {
          squad: [{ championId: 'barbar' }, { championId: 'okcu' }, { championId: 'dev' }],
          placements: [],
        },
        {
          squad: [{ championId: 'goblin' }, { championId: 'buyucu' }, { championId: 'barbar' }],
          placements: [],
        },
      ],
    };
    const battle = runBattle(balance, match).result;
    const out = transition(battle, balance);
    const { healMissingHpRatio, reviveDeadRatio, reviveHpRatio } = balance.transition;

    expect(out.team).toBe(battle.winner);
    // Senaryo hem iyileşmeyi hem geri dönmeyi kapsasın.
    expect(out.slots.some((s) => s.revived > 0)).toBe(true);
    expect(battle.slots[battle.winner].some((s) => s.survivors.some((u) => u.hp < u.maxHp))).toBe(
      true,
    );
    battle.slots[battle.winner].forEach((s, i) => {
      const t = out.slots[i];
      const revived = Math.floor(s.dead * reviveDeadRatio);
      const maxHp = maxHpOf(balance, s.championId, s.level);
      expect(t?.revived).toBe(revived);
      expect(t?.units).toEqual([
        ...s.survivors.map((u) => ({
          hp: u.hp + (u.maxHp - u.hp) * healMissingHpRatio,
          maxHp: u.maxHp,
        })),
        ...Array.from({ length: revived }, () => ({ hp: maxHp * reviveHpRatio, maxHp })),
      ]);
    });
    expect(stableHash(transition(runBattle(balance, match).result, balance))).toBe(stableHash(out));
  });
});
