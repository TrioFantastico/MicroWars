import { describe, expect, it } from 'vitest';
import {
  balance,
  secondsToTicks,
  type FrameUnit,
  type RaidResult,
  type SimFrame,
  type TransitionResult,
} from '@microwars/shared';
import type { FrameClock } from '../battle/LocalSimSource';
import { buildLocalRaidInput, isValidDrop, raidSummary, slotAlive, structureShot } from './raid';
import { RaidSource } from './RaidSource';

const lane = balance.village.entryLane;
const championIds = Object.keys(balance.champions).slice(0, balance.squad.slotCount);
const attacker: TransitionResult = {
  team: 0,
  slots: championIds.map((championId, slot) => {
    const hp = balance.champions[championId]!.hp;
    return {
      slot,
      championId,
      level: 1,
      units: [
        { hp, maxHp: hp },
        { hp, maxHp: hp },
      ],
      revived: 0,
    };
  }),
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
  };
}

describe('RaidSource', () => {
  it('bırakma bir sonraki tick uygulanır, kaydedilir; baskın süre dolunca biter', () => {
    const c = fakeClock();
    const source = new RaidSource(balance, buildLocalRaidInput(1, attacker, balance), c.clock);
    const frames: SimFrame[] = [];
    let result: RaidResult | null = null;
    source.onFrame((f) => frames.push(f));
    source.onEnd((r) => (result = r));
    source.start();
    c.frame(50);
    expect(frames.at(-1)!.units).toEqual([]);
    expect(frames.at(-1)!.structures.length).toBe(balance.village.buildings.length + 3);
    source.drop(0, (lane.minX + lane.maxX) / 2, balance.village.height / 2);
    c.frame(50);
    const last = frames.at(-1)!;
    expect(last.units.filter((u) => u.slot === 0).length).toBe(2);
    expect(source.commands).toEqual([
      { type: 'raidDrop', tick: last.tick, slot: 0, x: expect.any(Number), y: expect.any(Number) },
    ]);
    const max = secondsToTicks(balance.timings.raidMaxSeconds);
    for (let i = 0; i < max && !result; i++) c.frame(250);
    expect(result).not.toBeNull();
    expect(result!.endTick).toBeLessThanOrEqual(max);
  });
});

describe('baskın yardımcıları', () => {
  it('bırakma yalnızca şeritte ve alt çubuğun dışında geçerli', () => {
    const v = { height: balance.village.height };
    expect(isValidDrop({ x: lane.minX, y: 1 }, lane, v, false)).toBe(true);
    expect(isValidDrop({ x: lane.maxX + 0.1, y: 1 }, lane, v, false)).toBe(false);
    expect(isValidDrop({ x: lane.minX, y: -0.1 }, lane, v, false)).toBe(false);
    expect(isValidDrop({ x: lane.minX, y: 1 }, lane, v, true)).toBe(false);
  });

  it('slot kartı: bırakılmadan geçiş sayısı, sonra karedeki canlılar', () => {
    const u = (id: number, slot: number, state: FrameUnit['state']): FrameUnit => ({
      id,
      team: 0,
      slot,
      championId: 'barbar',
      x: 0,
      y: 0,
      hp: 1,
      maxHp: 1,
      state,
    });
    const alive = slotAlive(attacker, new Set([1]), [u(3, 1, 'moving'), u(4, 1, 'dead')]);
    expect(alive[0]).toBe(2);
    expect(alive[1]).toBe(1);
  });

  it('savunma atışı: gecikmesiz iz, gecikmeli yalnızca isabet; birim hasarı yok sayılır', () => {
    const defenses = Object.entries(balance.defenses).filter(([, d]) => d.attack);
    const typeOf = (id: string) => id;
    for (const [type, d] of defenses) {
      const shot = structureShot(
        { type: 'damage', tick: 1, sourceId: type, targetId: 7, amount: 1 },
        typeOf,
        balance,
      );
      expect(shot).toEqual({
        structureId: type,
        targetId: 7,
        kind: d.attack!.impactDelay > 0 ? 'impact' : 'tracer',
      });
    }
    expect(
      structureShot(
        { type: 'damage', tick: 1, sourceId: 3, targetId: 'x', amount: 1 },
        typeOf,
        balance,
      ),
    ).toBeNull();
  });

  it('özet: yıkılan yapı türleri, toplam hasar, ganimet', () => {
    const village = buildLocalRaidInput(1, attacker, balance).village;
    const [a, b] = village.structures;
    const summary = raidSummary(
      {
        endTick: 10,
        reason: 'timeout',
        structureDamage: { [a!.id]: 100, [b!.id]: 50.5 },
        destroyedStructureIds: [a!.id],
        townHallDestroyed: false,
        loot: { gold: 12, wood: 3 },
      },
      village,
    );
    expect(summary).toEqual({
      destroyed: [a!.type],
      totalDamage: 150.5,
      loot: { gold: 12, wood: 3 },
    });
  });
});
