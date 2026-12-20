import { describe, expect, it } from 'vitest';
import {
  applyLevel,
  balance,
  createDefaultVillage,
  secondsToTicks,
  type Balance,
  type Command,
  type RaidInput,
  type SimEvent,
  type SimFrame,
  type VillageStructure,
} from '@microwars/shared';
import { stableHash } from '../hash.js';
import { createRaidEngine } from './engine.js';
import { runRaid } from './run.js';

/** Hız ~0: hareket sonucu etkilemesin diye (0 şemada geçersiz). */
const STILL = 1e-6;

function testBalance(edit?: (b: Balance) => void): Balance {
  const b = JSON.parse(JSON.stringify(balance)) as Balance;
  edit?.(b);
  return b;
}

interface SlotSpec {
  championId: string;
  /** Birimlerin mevcut canları. */
  hps: number[];
  level?: number;
}

function input(b: Balance, slots: SlotSpec[], structures: VillageStructure[]): RaidInput {
  return {
    seed: 1,
    attacker: {
      team: 0,
      slots: slots.map((s, slot) => {
        const level = s.level ?? 1;
        const maxHp = applyLevel(b.champions[s.championId]!, level, b).hp;
        return {
          slot,
          championId: s.championId,
          level,
          units: s.hps.map((hp) => ({ hp, maxHp })),
          revived: 0,
        };
      }),
    },
    village: { width: b.village.width, height: b.village.height, structures },
  };
}

const drop = (tick: number, slot: number, x: number, y: number): Command => ({
  type: 'raidDrop',
  tick,
  slot,
  x,
  y,
});

const full = (b: Balance, championId: string, count: number) =>
  Array.from({ length: count }, () => b.champions[championId]!.hp);

/** Motoru en fazla ticks adım çalıştırır (bitince durur). */
function stepRaid(b: Balance, raid: RaidInput, commands: Command[], ticks: number) {
  const engine = createRaidEngine(b);
  engine.init(raid);
  const frames: SimFrame[] = [];
  while (!engine.isFinished() && frames.length < ticks) {
    const tick = frames.length + 1;
    frames.push(engine.step(commands.filter((c) => c.tick === tick)));
  }
  return { engine, frames };
}

type DamageEvent = Extract<SimEvent, { type: 'damage' }>;
const damages = (frames: SimFrame[]): DamageEvent[] =>
  frames.flatMap((f) => f.events).filter((e): e is DamageEvent => e.type === 'damage');

describe('baskın: bırakma', () => {
  const b = testBalance();

  it('slot şeritteki noktada tek grup iner; geçersiz bırakma yok sayılır', () => {
    const raid = input(
      b,
      [
        { championId: 'barbar', hps: full(b, 'barbar', 4) },
        { championId: 'goblin', hps: [] },
        { championId: 'okcu', hps: full(b, 'okcu', 2) },
      ],
      [{ id: 'belediye', type: 'belediye', x: 22, y: 10 }],
    );
    const commands = [
      drop(1, 0, 2, 10),
      drop(1, 1, 2, 10), // boş slot
      drop(1, 2, 5, 10), // şerit dışı (x)
      drop(1, 2, 2, 25), // köy dışı (y)
      drop(1, 9, 2, 10), // bilinmeyen slot
      drop(2, 0, 1, 5), // ikinci bırakma
    ];
    const { frames } = stepRaid(b, raid, commands, 3);

    const first = frames[0]!;
    expect(first.units.map((u) => u.id)).toEqual([1, 2, 3, 4]);
    expect(first.units.every((u) => u.slot === 0 && u.state === 'moving')).toBe(true);
    // 2x2 ızgara (2·unitRadius aralık) noktada ortalanır; hedef sağda, yalnız x'te yürür.
    const step = b.champions.barbar!.speed * 0.05;
    const r = b.battle.unitRadius;
    expect(first.units.map((u) => u.y)).toEqual([10 - r, 10 - r, 10 + r, 10 + r]);
    first.units.forEach((u, i) => {
      expect(u.x).toBeCloseTo(2 + (i % 2 === 0 ? -r : r) + step, 9);
    });
    // İkinci bırakma grubu yerinden oynatmaz; diğer slotlar hiç inmez.
    expect(frames[1]!.units[0]!.x).toBeCloseTo(first.units[0]!.x + step, 9);
    expect(frames[2]!.units).toHaveLength(4);
  });

  it('birimler TransitionResult canlarıyla iner; bırakılmayan birim savaşa katılmaz', () => {
    const raid = input(
      b,
      [
        { championId: 'barbar', hps: [50] },
        { championId: 'okcu', hps: full(b, 'okcu', 1) },
      ],
      [{ id: 'belediye', type: 'belediye', x: 22, y: 10 }],
    );
    const { frames } = stepRaid(b, raid, [drop(1, 0, 2, 10)], 1);
    expect(frames[0]!.units).toEqual([
      expect.objectContaining({ id: 1, hp: 50, maxHp: b.champions.barbar!.hp }),
    ]);
  });
});

describe('baskın: hedefleme ve hareket', () => {
  const b = testBalance();
  const mines: VillageStructure[] = [
    { id: 'b_maden', type: 'altin_madeni', x: 14, y: 5 },
    { id: 'a_maden', type: 'altin_madeni', x: 14, y: 15 },
  ];

  it('eşit mesafede küçük id, değilse en yakın yapı hedeflenir', () => {
    const tie = input(b, [{ championId: 'barbar', hps: [180] }], mines);
    const tieRun = stepRaid(b, tie, [drop(1, 0, 2, 10)], 400);
    expect(damages(tieRun.frames)[0]!.targetId).toBe('a_maden');

    const near = stepRaid(b, tie, [drop(1, 0, 2, 6)], 400);
    expect(damages(near.frames)[0]!.targetId).toBe('b_maden');
  });

  it('menzil yapı kenarından ölçülür, yol düz çizgidir', () => {
    const raid = input(
      b,
      [{ championId: 'okcu', hps: [90] }],
      [{ id: 'belediye', type: 'belediye', x: 22, y: 10 }],
    );
    const { frames } = stepRaid(b, raid, [drop(1, 0, 2, 10)], 400);
    const firstHit = damages(frames)[0]!;
    const unit = frames[firstHit.tick - 1]!.units[0]!;
    // Belediye sol kenarı 20; okçu kenara range + unitRadius mesafede durur.
    expect(unit.x).toBeCloseTo(20 - b.champions.okcu!.range - b.battle.unitRadius, 9);
    expect(unit.y).toBe(10);
  });

  it('barikat yalnız en yakın yapı olarak oyalar, yıkılınca sıradakine geçilir', () => {
    const b = testBalance((t) => {
      t.defenses.barikat!.hp = 100;
    });
    const raid = input(
      b,
      [{ championId: 'barbar', hps: [180] }],
      [
        { id: 'barikat_1', type: 'barikat', x: 8, y: 10 },
        { id: 'belediye', type: 'belediye', x: 22, y: 10 },
      ],
    );
    const { frames } = stepRaid(b, raid, [drop(1, 0, 2, 10)], 2000);
    const hits = damages(frames);
    const lastBarricadeHit = hits.findLastIndex((h) => h.targetId === 'barikat_1');
    expect(hits.slice(0, lastBarricadeHit + 1).every((h) => h.targetId === 'barikat_1')).toBe(true);
    expect(hits[lastBarricadeHit + 1]!.targetId).toBe('belediye');
  });
});

describe('baskın: savunmalar', () => {
  const b = testBalance((t) => {
    for (const c of Object.values(t.champions)) c.speed = STILL;
  });
  const tower = applyLevel(b.defenses.okcu_kulesi!, 1, b).attack!;
  const mortar = b.defenses.havan!.attack!;

  it('okçu kulesi menzildeki en yakın birime tek hedef vurur', () => {
    const raid = input(
      b,
      [{ championId: 'barbar', hps: full(b, 'barbar', 2) }],
      [{ id: 'kule', type: 'okcu_kulesi', x: 10, y: 10, level: 1 }],
    );
    const { frames } = stepRaid(b, raid, [drop(1, 0, 2, 10)], 200);
    const shots = damages(frames).filter((d) => d.sourceId === 'kule');
    const interval = secondsToTicks(tower.interval);
    const shotsToKill = Math.ceil(b.champions.barbar!.hp / tower.damage);
    // İkinci birim (x 2.3) kuleye daha yakın: ölene kadar o, sonra diğeri.
    expect(shots.slice(0, shotsToKill).map((s) => [s.tick, s.targetId])).toEqual(
      Array.from({ length: shotsToKill }, (_, i) => [1 + i * interval, 2]),
    );
    expect(shots[shotsToKill]!.targetId).toBe(1);
    expect(shots[0]!.amount).toBe(tower.damage);
  });

  it('menzil dışındaki birime ateş edilmez; seviye hasarı applyLevel ile', () => {
    const far = input(
      b,
      [{ championId: 'barbar', hps: [180] }],
      [{ id: 'kule', type: 'okcu_kulesi', x: 15, y: 10, level: 1 }],
    );
    expect(damages(stepRaid(b, far, [drop(1, 0, 2, 10)], 100).frames)).toHaveLength(0);

    const leveled = input(
      b,
      [{ championId: 'barbar', hps: [180] }],
      [{ id: 'kule', type: 'okcu_kulesi', x: 10, y: 10, level: 2 }],
    );
    const shot = damages(stepRaid(b, leveled, [drop(1, 0, 2, 10)], 1).frames)[0]!;
    expect(shot.amount).toBeCloseTo(applyLevel(b.defenses.okcu_kulesi!, 2, b).attack!.damage, 9);
  });

  it('havan en az menzil içindeki birime ateş etmez', () => {
    // Havan sol kenarı 4, birim kenarı 2.3: boşluk 1.7 < minRange.
    const raid = input(
      b,
      [{ championId: 'barbar', hps: [180] }],
      [{ id: 'havan', type: 'havan', x: 5, y: 10, level: 1 }],
    );
    const { frames } = stepRaid(b, raid, [drop(1, 0, 2, 10)], 200);
    expect(damages(frames).filter((d) => d.sourceId === 'havan')).toHaveLength(0);
  });

  it('havan mermisi gecikmeyle atış anındaki konuma düşer, alandakilerin hepsine vurur', () => {
    const raid = input(
      b,
      [{ championId: 'barbar', hps: full(b, 'barbar', 4) }],
      [{ id: 'havan', type: 'havan', x: 12, y: 10, level: 1 }],
    );
    const { frames } = stepRaid(b, raid, [drop(1, 0, 2, 10)], 60);
    const shells = damages(frames).filter((d) => d.sourceId === 'havan');
    const impact = 1 + secondsToTicks(mortar.impactDelay);
    expect(shells.map((d) => [d.tick, d.targetId, d.amount])).toEqual(
      [1, 2, 3, 4].map((id) => [impact, id, mortar.damage]),
    );
  });

  it('atıştan sonra uzaklaşan birim isabet almaz', () => {
    const fast = testBalance((t) => {
      t.champions.barbar!.speed = 5;
    });
    const raid = input(
      fast,
      [{ championId: 'barbar', hps: [180] }],
      [{ id: 'havan', type: 'havan', x: 12, y: 10, level: 1 }],
    );
    const { frames } = stepRaid(
      fast,
      raid,
      [drop(1, 0, 2, 10)],
      1 + secondsToTicks(mortar.impactDelay),
    );
    expect(damages(frames).filter((d) => d.sourceId === 'havan')).toHaveLength(0);
  });
});

describe('baskın: yapı canı ve bitiş', () => {
  it('hasar kalan canla sınırlı; yıkılan yapı olay ve sonuçta yer alır', () => {
    const b = testBalance((t) => {
      t.buildings.altin_madeni!.hp = 50;
    });
    const raid = input(
      b,
      [{ championId: 'barbar', hps: [180] }],
      [{ id: 'maden', type: 'altin_madeni', x: 6, y: 10 }],
    );
    const run = runRaid(b, raid, [drop(1, 0, 2, 10)]);
    const dmg = b.champions.barbar!.damage;
    expect(damages(run.frames).map((d) => d.amount)).toEqual([dmg, 50 - dmg]);
    const destroyed = run.frames
      .flatMap((f) => f.events)
      .filter((e) => e.type === 'buildingDestroyed');
    expect(destroyed).toEqual([
      expect.objectContaining({ structureId: 'maden', structureType: 'altin_madeni' }),
    ]);
    expect(run.result).toMatchObject({
      reason: 'allDestroyed',
      structureDamage: { maden: 50 },
      destroyedStructureIds: ['maden'],
      townHallDestroyed: false,
    });
    expect(run.frames.at(-1)!.structures[0]).toMatchObject({ hp: 0, destroyed: true });
  });

  it('belediye düşünce baskın sürer', () => {
    const b = testBalance((t) => {
      t.buildings.belediye!.hp = 50;
    });
    const raid = input(
      b,
      [{ championId: 'barbar', hps: [180] }],
      [
        { id: 'belediye', type: 'belediye', x: 7, y: 10 },
        { id: 'oduncu', type: 'oduncu', x: 25, y: 10 },
      ],
    );
    const run = runRaid(b, raid, [drop(1, 0, 2, 10)]);
    const fall = run.frames.find((f) =>
      f.events.some((e) => e.type === 'buildingDestroyed' && e.structureId === 'belediye'),
    )!;
    expect(fall.tick).toBeLessThan(run.result.endTick);
    expect(run.result.townHallDestroyed).toBe(true);
    expect(damages(run.frames).at(-1)!.targetId).toBe('oduncu');
  });

  it('hiç bırakma yoksa süre dolunca biter', () => {
    const b = testBalance();
    const run = runRaid(
      b,
      input(b, [{ championId: 'barbar', hps: [180] }], createDefaultVillage(b).structures),
    );
    expect(run.result).toMatchObject({
      reason: 'timeout',
      endTick: secondsToTicks(b.timings.raidMaxSeconds),
      loot: { gold: 0, wood: 0 },
    });
    expect(run.frames.every((f) => f.units.length === 0)).toBe(true);
  });

  it('tüm saldıranlar ölünce biter; bırakılmamış birim varken bitmez', () => {
    const b = testBalance((t) => {
      t.champions.barbar!.speed = STILL;
    });
    const tower = [{ id: 'kule', type: 'okcu_kulesi', x: 10, y: 10, level: 1 }];
    const lone = runRaid(b, input(b, [{ championId: 'barbar', hps: [10] }], tower), [
      drop(1, 0, 2, 10),
    ]);
    expect(lone.result).toMatchObject({ reason: 'attackersDead', endTick: 1 });

    const waiting = stepRaid(
      b,
      input(
        b,
        [
          { championId: 'barbar', hps: [10] },
          { championId: 'okcu', hps: [90] },
        ],
        tower,
      ),
      [drop(1, 0, 2, 10)],
      5,
    );
    expect(waiting.engine.isFinished()).toBe(false);

    const empty = runRaid(b, input(b, [{ championId: 'barbar', hps: [] }], tower));
    expect(empty.result).toMatchObject({ reason: 'attackersDead', endTick: 1 });
  });

  it('bitmeden result, bittikten sonra step hata fırlatır', () => {
    const b = testBalance();
    const engine = createRaidEngine(b);
    engine.init(input(b, [{ championId: 'barbar', hps: [] }], createDefaultVillage(b).structures));
    expect(() => engine.result()).toThrow();
    engine.step([]);
    expect(engine.isFinished()).toBe(true);
    expect(() => engine.step([])).toThrow();
  });
});

describe('baskın: determinizm', () => {
  it('aynı girdi + komutlar iki kez → aynı sonuç ve frame hash', () => {
    const b = testBalance();
    const raid = input(
      b,
      [
        { championId: 'barbar', hps: full(b, 'barbar', 6) },
        { championId: 'okcu', hps: full(b, 'okcu', 4) },
        { championId: 'dev', hps: [1200, 700] },
        { championId: 'goblin', hps: full(b, 'goblin', 8) },
        { championId: 'buyucu', hps: full(b, 'buyucu', 2) },
      ],
      createDefaultVillage(b).structures,
    );
    const commands = [
      drop(1, 2, 2, 10),
      drop(15, 0, 2, 10),
      drop(30, 1, 1, 6),
      drop(30, 3, 3, 15),
      drop(45, 4, 2, 12),
    ];
    const a = runRaid(b, raid, commands);
    const c = runRaid(b, raid, commands);
    expect(stableHash(a.result)).toBe(stableHash(c.result));
    expect(stableHash(a.frames)).toBe(stableHash(c.frames));
  });
});
