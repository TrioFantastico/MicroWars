import { describe, expect, it } from 'vitest';
import {
  balance,
  secondsToTicks,
  type Command,
  type FrameUnit,
  type RaidInput,
  type RaidResult,
  type SimFrame,
  type TransitionResult,
} from '@microwars/shared';
import type { FrameClock } from '../battle/LocalSimSource';
import {
  buildLocalRaidInput,
  isValidDrop,
  orderAccepted,
  raidSummary,
  slotAlive,
  structureAt,
  structureShot,
} from './raid';
import { RaidSource, type ReplaySpeed } from './RaidSource';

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

describe('RaidSource sancak ve kabul', () => {
  const mid = { x: (lane.minX + lane.maxX) / 2, y: balance.village.height / 2 };

  function started() {
    const c = fakeClock();
    const input = buildLocalRaidInput(1, attacker, balance);
    const source = new RaidSource(balance, input, c.clock);
    source.start();
    c.frame(50);
    return { c, source, input };
  }

  it('geçersiz bırakma ve ikinci bırakma kaydedilmez', () => {
    const { c, source } = started();
    expect(source.drop(0, lane.maxX + 1, mid.y)).toBe(false);
    expect(source.drop(0, mid.x, mid.y)).toBe(true);
    expect(source.drop(0, mid.x, mid.y)).toBe(false);
    c.frame(50);
    expect(source.commands.map((cmd) => cmd.type)).toEqual(['raidDrop']);
  });

  it('emir: sahada olmayan slota ve köy dışına reddedilir, hak düşmez; hak bitince reddedilir', () => {
    const { c, source, input } = started();
    const target = input.village.structures[0]!;
    expect(source.order(0, { kind: 'structure', structureId: target.id })).toBe(false);
    source.drop(0, mid.x, mid.y);
    c.frame(50);
    expect(source.order(0, { kind: 'position', x: -1, y: 1 })).toBe(false);
    expect(source.order(0, { kind: 'structure', structureId: 'yok' })).toBe(false);
    expect(source.ordersLeft).toBe(balance.raid.bannerOrders);
    for (let i = 0; i < balance.raid.bannerOrders; i++) {
      expect(source.order(0, { kind: 'position', x: 5, y: 5 })).toBe(true);
    }
    expect(source.ordersLeft).toBe(0);
    expect(source.order(0, { kind: 'structure', structureId: target.id })).toBe(false);
    c.frame(50);
    const orders = source.commands.filter((cmd) => cmd.type === 'raidOrder');
    expect(orders).toHaveLength(balance.raid.bannerOrders);
    expect(orders.every((o) => o.tick === source.commands.at(-1)!.tick)).toBe(true);
  });

  it('geri çekilme bir kez kuyruğa girer, sonraki tick baskını bitirir', () => {
    const { c, source } = started();
    let result: RaidResult | null = null;
    source.onEnd((r) => (result = r));
    expect(source.retreat()).toBe(true);
    expect(source.retreat()).toBe(false);
    c.frame(50);
    expect(result!.reason).toBe('retreat');
    expect(source.commands).toEqual([{ type: 'raidRetreat', tick: 2 }]);
    expect(source.retreat()).toBe(false);
  });

  it('finishNow kalan adımları çizmeden işletir, onEnd bir kez çağrılır', () => {
    const { source } = started();
    let frames = 0;
    let ends = 0;
    source.onFrame(() => frames++);
    source.onEnd(() => ends++);
    source.drop(1, mid.x, mid.y);
    source.finishNow();
    source.finishNow();
    expect(frames).toBe(0);
    expect(ends).toBe(1);
    expect(source.isFinished).toBe(true);
    expect(source.commands).toEqual([expect.objectContaining({ type: 'raidDrop', tick: 2 })]);
  });
});

describe('baskın yardımcıları', () => {
  const structure = { id: 's', type: 'x', x: 10, y: 10, hp: 1, maxHp: 1, destroyed: false };
  const unit: FrameUnit = {
    id: 1,
    team: 0,
    slot: 2,
    championId: 'barbar',
    x: 0,
    y: 0,
    hp: 1,
    maxHp: 1,
    state: 'moving',
  };
  const village = { width: 30, height: 30 };

  it('emir kabulü sim kuralının aynası', () => {
    const frame = { units: [unit], structures: [structure] };
    const s = { kind: 'structure', structureId: 's' } as const;
    expect(orderAccepted(frame, 2, s, village, 1)).toBe(true);
    expect(orderAccepted(frame, 2, s, village, 0)).toBe(false);
    expect(orderAccepted(frame, 1, s, village, 1)).toBe(false);
    expect(orderAccepted(null, 2, s, village, 1)).toBe(false);
    const dead = { units: [{ ...unit, state: 'dead' as const }], structures: [structure] };
    expect(orderAccepted(dead, 2, s, village, 1)).toBe(false);
    const ruined = { units: [unit], structures: [{ ...structure, destroyed: true }] };
    expect(orderAccepted(ruined, 2, s, village, 1)).toBe(false);
    expect(orderAccepted(frame, 2, { kind: 'position', x: 30, y: 0 }, village, 1)).toBe(true);
    expect(orderAccepted(frame, 2, { kind: 'position', x: 30.1, y: 0 }, village, 1)).toBe(false);
  });

  it('noktadaki yapı: taban dikdörtgeni, yıkılan sayılmaz', () => {
    const size = () => ({ w: 2, h: 4 });
    expect(structureAt({ x: 11, y: 12 }, [structure], size)).toBe(structure);
    expect(structureAt({ x: 11.1, y: 10 }, [structure], size)).toBeUndefined();
    expect(
      structureAt({ x: 10, y: 10 }, [{ ...structure, destroyed: true }], size),
    ).toBeUndefined();
  });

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

describe('RaidSource tekrar izleme', () => {
  const mid = { x: (lane.minX + lane.maxX) / 2, y: balance.village.height / 2 };

  /** Canlı baskın: iki bırakma, bir sancak; sonuna kadar oynar. */
  function live() {
    const c = fakeClock();
    const input = buildLocalRaidInput(7, attacker, balance);
    const source = new RaidSource(balance, input, c.clock);
    let result: RaidResult | null = null;
    source.onEnd((r) => (result = r));
    source.start();
    c.frame(50);
    source.drop(0, mid.x, mid.y);
    c.frame(50);
    c.frame(50);
    source.drop(1, mid.x, mid.y - 1);
    c.frame(500);
    source.order(0, { kind: 'structure', structureId: input.village.structures[0]!.id });
    for (let i = 0; i < 10_000 && !result; i++) c.frame(250);
    return { input, commands: [...source.commands], result: result! };
  }

  function replay(
    input: RaidInput,
    commands: readonly Command[],
    speed: ReplaySpeed,
    frameMs: number,
  ) {
    const c = fakeClock();
    const source = new RaidSource(balance, input, c.clock, { replay: commands });
    source.setSpeed(speed);
    let result: RaidResult | null = null;
    const seen: Command[] = [];
    let steps = 0;
    source.onCommands((cmds) => seen.push(...cmds));
    source.onFrame(() => steps++);
    source.onEnd((r) => (result = r));
    source.start();
    let frames = 0;
    for (; frames < 100_000 && !result; frames++) c.frame(frameMs);
    return { result: result!, seen, frames, steps, source };
  }

  it('kaydedilen komutlarla 1x ve 2x tekrar RaidResult ile birebir aynı', () => {
    const { input, commands, result } = live();
    expect(commands.map((c) => c.type)).toEqual(['raidDrop', 'raidDrop', 'raidOrder']);
    const one = replay(input, commands, 1, 16);
    const two = replay(input, commands, 2, 16);
    expect(one.result).toEqual(result);
    expect(two.result).toEqual(result);
    expect(one.seen).toEqual(commands);
    expect(two.seen).toEqual(commands);
    expect(two.steps).toBe(one.steps);
    // 2x aynı tick sayısına yaklaşık yarı sürede varır.
    expect(two.frames).toBeLessThan(one.frames * 0.6);
  });

  it('tekrarda bırakma, sancak ve geri çekilme kapalı', () => {
    const { input, commands } = live();
    const { source } = replay(input, commands, 1, 16);
    expect(source.isReplay).toBe(true);
    const fresh = new RaidSource(balance, input, fakeClock().clock, { replay: commands });
    expect(fresh.drop(2, mid.x, mid.y)).toBe(false);
    expect(fresh.order(0, { kind: 'position', x: 5, y: 5 })).toBe(false);
    expect(fresh.retreat()).toBe(false);
  });
});
