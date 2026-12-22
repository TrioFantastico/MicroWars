import {
  balance,
  type BattleEngine,
  type BattleResult,
  type Command,
  type FrameUnit,
  type MatchInput,
  type SimEvent,
} from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { BattleRunner } from './BattleRunner.js';

const input: MatchInput = {
  seed: 1,
  arenaId: Object.keys(balance.arenas)[0]!,
  players: [
    { squad: [], placements: [] },
    { squad: [], placements: [] },
  ],
};
const finalResult: BattleResult = {
  winner: 0,
  reason: 'elimination',
  endTick: 3,
  slots: [[], []],
};

/** Komutları kaydeden ve her tick verilen olayları üreten motor. */
function fakeEngine(eventsAt: (tick: number) => SimEvent[], units: FrameUnit[] = []) {
  const received: (readonly Command[])[] = [];
  const engine: BattleEngine = {
    init: () => undefined,
    step(commands) {
      received.push(commands);
      const tick = received.length;
      return { tick, units, structures: [], events: eventsAt(tick) };
    },
    isFinished: () => received.length >= finalResult.endTick,
    result: () => finalResult,
  };
  return { engine, received };
}

describe('BattleRunner', () => {
  it("komutu uygulanacağı frame.tick ile işaretler; ilk step tick 1'dir", () => {
    const { engine, received } = fakeEngine(() => []);
    const runner = new BattleRunner(engine, input, balance.champions);
    const ability = { abilityId: 'meteor', x: 1, y: 2 };
    runner.queueAbility(1, ability);
    expect(runner.step().tick).toBe(1);
    runner.step();
    runner.queueAbility(0, ability);
    runner.step();
    expect(received).toEqual([
      [{ type: 'ability', tick: 1, team: 1, ...ability }],
      [],
      [{ type: 'ability', tick: 3, team: 0, ...ability }],
    ]);
  });

  it('yalnızca iletilecek olayları tick sırasıyla biriktirir ve bir kez verir', () => {
    const { engine } = fakeEngine((tick) => [
      { type: 'damage', tick, sourceId: 1, targetId: 2, amount: 5 },
      { type: 'death', tick, unitId: tick },
    ]);
    const runner = new BattleRunner(engine, input, balance.champions);
    expect(runner.takeEvents()).toEqual([]);
    runner.step();
    runner.step();
    expect(runner.takeEvents()).toEqual([
      { type: 'death', tick: 1, unitId: 1 },
      { type: 'death', tick: 2, unitId: 2 },
    ]);
    expect(runner.takeEvents()).toEqual([]);
  });

  it('hasarı yalnızca menzilli birim vurduysa iletir; yakın dövüş ve meteor hasarı gitmez', () => {
    const ids = Object.keys(balance.champions);
    const units = ids.map((championId, id): FrameUnit => {
      const state = id % 2 === 0 ? 'attacking' : 'dead';
      return { id, team: 0, slot: 0, championId, x: 0, y: 0, hp: 1, maxHp: 1, state };
    });
    const hit = (tick: number, sourceId: number | string): SimEvent => {
      return { type: 'damage', tick, sourceId, targetId: 99, amount: 5 };
    };
    const { engine } = fakeEngine(
      (tick) => [...units.map((u) => hit(tick, u.id)), hit(tick, 'meteor')],
      units,
    );
    const runner = new BattleRunner(engine, input, balance.champions);
    runner.step();
    runner.step();
    const okcu = ids.indexOf('okcu');
    const buyucu = ids.indexOf('buyucu');
    expect(runner.takeEvents()).toEqual([
      hit(1, okcu),
      hit(1, buyucu),
      hit(2, okcu),
      hit(2, buyucu),
    ]);
  });

  it('skill olayını değiştirmeden iletir', () => {
    const skill = (tick: number): SimEvent => {
      return { type: 'skill', tick, unitId: 4, skill: 'sahte', phase: 'start', targetIds: [7] };
    };
    const { engine } = fakeEngine((tick) => [skill(tick)]);
    const runner = new BattleRunner(engine, input, balance.champions);
    runner.step();
    runner.step();
    expect(runner.takeEvents()).toEqual([skill(1), skill(2)]);
  });

  it('sonucu yalnızca motor bitince verir', () => {
    const runner = new BattleRunner(fakeEngine(() => []).engine, input, balance.champions);
    runner.step();
    runner.step();
    expect(runner.result()).toBeNull();
    runner.step();
    expect(runner.result()).toBe(finalResult);
  });
});
