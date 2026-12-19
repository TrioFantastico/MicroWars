import { describe, expect, it } from 'vitest';
import { balance, TICK_MS } from '@microwars/shared';
import { createRng } from './rng.js';
import { stableHash } from './hash.js';
import { createBattleEngine } from './battle/engine.js';
import type { Command, MatchInput, SimFrame } from '@microwars/shared';

describe('rng', () => {
  it('aynı tohum aynı diziyi verir', () => {
    const a = createRng(42);
    const b = createRng(42);
    const seqA = Array.from({ length: 100 }, () => a.next());
    const seqB = Array.from({ length: 100 }, () => b.next());
    expect(seqA).toEqual(seqB);
    expect(seqA.every((n) => n >= 0 && n < 1)).toBe(true);
  });

  it('farklı tohum farklı dizi verir', () => {
    expect(createRng(1).next()).not.toBe(createRng(2).next());
  });

  it('int sınırlar içinde kalır', () => {
    const rng = createRng(7);
    for (let i = 0; i < 1000; i++) {
      const n = rng.int(3, 5);
      expect(n >= 3 && n <= 5).toBe(true);
    }
  });
});

describe('stableHash', () => {
  it('anahtar sırasından bağımsızdır', () => {
    expect(stableHash({ a: 1, b: [1, 2] })).toBe(stableHash({ b: [1, 2], a: 1 }));
    expect(stableHash({ a: 1 })).not.toBe(stableHash({ a: 2 }));
  });
});

describe('determinizm', () => {
  it('shared sözleşmesi okunabilir', () => {
    expect(TICK_MS).toBe(50);
    expect(balance.champions['barbar']?.behavior).toBe('melee');
  });

  const input: MatchInput = {
    seed: 7,
    arenaId: 'acik_ova',
    players: [
      {
        squad: ['barbar', 'okcu', 'dev', 'goblin', 'buyucu'].map((championId) => ({ championId })),
        placements: [{ slot: 0, x: 10, y: 15, count: 4 }],
      },
      {
        squad: ['dev', 'barbar', 'barbar', 'okcu', 'buyucu'].map((championId, i) => ({
          championId,
          level: i === 1 ? 3 : 1,
        })),
        placements: [],
      },
    ],
  };
  const commands: Command[] = [
    { type: 'ability', tick: 200, team: 0, abilityId: 'meteor', x: 20, y: 8 },
  ];

  function run() {
    const engine = createBattleEngine(balance);
    engine.init(input);
    const frames: SimFrame[] = [];
    while (!engine.isFinished()) {
      const tick = frames.length + 1;
      frames.push(engine.step(commands.filter((c) => c.tick === tick)));
    }
    return { result: engine.result(), frames };
  }

  it("aynı girdi iki çalıştırmada aynı sonuç hash'ini verir", () => {
    const a = run();
    const b = run();
    expect(stableHash(a.result)).toBe(stableHash(b.result));
    expect(stableHash(a.frames)).toBe(stableHash(b.frames));
    expect(a.frames.length).toBe(a.result.endTick);
  });
});
