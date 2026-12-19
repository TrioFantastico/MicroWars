import {
  balance,
  type BattleEngine,
  type BattleResult,
  type Command,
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
function fakeEngine(eventsAt: (tick: number) => SimEvent[]) {
  const received: (readonly Command[])[] = [];
  const engine: BattleEngine = {
    init: () => undefined,
    step(commands) {
      received.push(commands);
      const tick = received.length;
      return { tick, units: [], structures: [], events: eventsAt(tick) };
    },
    isFinished: () => received.length >= finalResult.endTick,
    result: () => finalResult,
  };
  return { engine, received };
}

describe('BattleRunner', () => {
  it("komutu uygulanacağı frame.tick ile işaretler; ilk step tick 1'dir", () => {
    const { engine, received } = fakeEngine(() => []);
    const runner = new BattleRunner(engine, input);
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
    const runner = new BattleRunner(engine, input);
    expect(runner.takeEvents()).toEqual([]);
    runner.step();
    runner.step();
    expect(runner.takeEvents()).toEqual([
      { type: 'death', tick: 1, unitId: 1 },
      { type: 'death', tick: 2, unitId: 2 },
    ]);
    expect(runner.takeEvents()).toEqual([]);
  });

  it('sonucu yalnızca motor bitince verir', () => {
    const runner = new BattleRunner(fakeEngine(() => []).engine, input);
    runner.step();
    runner.step();
    expect(runner.result()).toBeNull();
    runner.step();
    expect(runner.result()).toBe(finalResult);
  });
});
