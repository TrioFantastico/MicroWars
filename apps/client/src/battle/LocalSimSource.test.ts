import { describe, expect, it } from 'vitest';
import {
  balance,
  type BattleResult,
  type MatchInput,
  type SimEvent,
  type SimFrame,
} from '@microwars/shared';
import { LocalSimSource, type FrameClock } from './LocalSimSource';

const squad = Object.keys(balance.champions)
  .slice(0, balance.squad.slotCount)
  .map((championId) => ({ championId }));
const input: MatchInput = {
  seed: 1,
  arenaId: Object.keys(balance.arenas)[0]!,
  players: [
    { squad, placements: [] },
    { squad, placements: [] },
  ],
};

function fakeClock() {
  let t = 0;
  let pending: (() => void) | null = null;
  const clock: FrameClock = {
    now: () => t,
    request: (cb) => {
      pending = cb;
      return 1;
    },
    cancel: () => {
      pending = null;
    },
  };
  return {
    clock,
    frame(dt: number) {
      t += dt;
      const cb = pending;
      pending = null;
      cb?.();
    },
    get scheduled() {
      return pending !== null;
    },
  };
}

describe('LocalSimSource', () => {
  it('ilk kare tick 1; 50 ms sabit adım; tek karede en fazla 5 adım', () => {
    const c = fakeClock();
    const source = new LocalSimSource(balance, input, 0, c.clock);
    const ticks: number[] = [];
    source.onFrame((f: SimFrame) => ticks.push(f.tick));
    source.start();
    c.frame(30);
    expect(ticks).toEqual([]);
    c.frame(30);
    expect(ticks).toEqual([1]);
    c.frame(60_000);
    expect(ticks).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('savaş bitince onEnd bir kez çağrılır ve döngü durur', () => {
    const c = fakeClock();
    const source = new LocalSimSource(balance, input, 0, c.clock);
    const results: BattleResult[] = [];
    let last = 0;
    source.onFrame((f) => (last = f.tick));
    source.onEnd((r) => results.push(r));
    source.start();
    for (let i = 0; i < 10_000 && c.scheduled; i++) c.frame(250);
    expect(results).toHaveLength(1);
    expect(results[0]!.endTick).toBe(last);
    expect(c.scheduled).toBe(false);
  });

  it('stop sonrası adım işlenmez', () => {
    const c = fakeClock();
    const source = new LocalSimSource(balance, input, 0, c.clock);
    let count = 0;
    source.onFrame(() => count++);
    source.start();
    source.stop();
    c.frame(1000);
    expect(count).toBe(0);
  });

  it('castAbility: komut sonraki adımda kendi takımıyla işlenir, cast olayı gelir', () => {
    const c = fakeClock();
    const source = new LocalSimSource(balance, input, 1, c.clock);
    const casts: SimEvent[] = [];
    source.onEvents((events) =>
      casts.push(...events.filter((e) => e.type === 'meteor' && e.phase === 'cast')),
    );
    source.start();
    c.frame(60);
    source.castAbility('meteor', 12, 10);
    c.frame(50);
    expect(casts).toEqual([{ type: 'meteor', tick: 2, phase: 'cast', team: 1, x: 12, y: 10 }]);
  });
});
