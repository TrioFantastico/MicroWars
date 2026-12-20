import { describe, expect, it } from 'vitest';
import { createDefaultVillage, type SimEvent, type SimFrame } from '@microwars/shared';
import { stableHash } from '../hash.js';
import { runRaid } from './run.js';
import {
  damages,
  drop,
  full,
  input,
  order,
  retreat,
  STILL,
  stepRaid,
  testBalance,
} from './testing.js';

type LootEvent = Extract<SimEvent, { type: 'loot' }>;
const loots = (frames: SimFrame[]): LootEvent[] =>
  frames.flatMap((f) => f.events).filter((e): e is LootEvent => e.type === 'loot');

/** Birimin yaptığı ilk saldırı. */
const firstHitBy = (frames: SimFrame[], unitId: number) =>
  damages(frames).find((d) => d.sourceId === unitId)!;

describe('baskın: ganimet', () => {
  it('kısmi hasarda (hasar / azami can) oranında, aşağı yuvarlanır; olaylar toplamı sonuca eşit', () => {
    const b = testBalance();
    const raid = input(
      b,
      [{ championId: 'okcu', hps: [90] }],
      [{ id: 'maden', type: 'altin_madeni', x: 10, y: 10 }],
    );
    const run = runRaid(b, raid, [drop(1, 0, 2, 10), retreat(400)]);
    const dealt = run.result.structureDamage.maden!;
    const mine = b.buildings.altin_madeni!;
    if (mine.role !== 'resource') throw new Error('altin_madeni kaynak tesisi olmalı');
    expect(dealt).toBeGreaterThan(0);
    expect(dealt).toBeLessThan(mine.hp);
    expect(run.result.loot).toEqual({
      gold: Math.floor((dealt / mine.hp) * mine.lootAtFullDestruction),
      wood: 0,
    });
    const events = loots(run.frames);
    expect(events.every((e) => Number.isInteger(e.amount.gold) && e.amount.wood === 0)).toBe(true);
    expect(events.reduce((sum, e) => sum + e.amount.gold, 0)).toBe(run.result.loot.gold);
  });

  it('tam yıkımda lootAtFullDestruction; belediye ve savunmalar ganimet vermez', () => {
    const b = testBalance((t) => {
      t.buildings.altin_madeni!.hp = 40;
      t.buildings.oduncu!.hp = 40;
      t.buildings.belediye!.hp = 40;
      t.defenses.barikat!.hp = 40;
    });
    const raid = input(
      b,
      [{ championId: 'barbar', hps: [180] }],
      [
        { id: 'maden', type: 'altin_madeni', x: 6, y: 4 },
        { id: 'oduncu', type: 'oduncu', x: 6, y: 16 },
        { id: 'belediye', type: 'belediye', x: 7, y: 10 },
        { id: 'barikat', type: 'barikat', x: 12, y: 10, level: 1 },
      ],
    );
    const run = runRaid(b, raid, [drop(1, 0, 2, 10)]);
    expect(run.result.reason).toBe('allDestroyed');
    expect(run.result.townHallDestroyed).toBe(true);
    const gold = b.buildings.altin_madeni!;
    const wood = b.buildings.oduncu!;
    if (gold.role !== 'resource' || wood.role !== 'resource') throw new Error('kaynak tesisi');
    expect(run.result.loot).toEqual({
      gold: gold.lootAtFullDestruction,
      wood: wood.lootAtFullDestruction,
    });
    expect(new Set(loots(run.frames).map((e) => e.structureId))).toEqual(
      new Set(['maden', 'oduncu']),
    );
  });
});

describe('baskın: trait davranışları', () => {
  it('dev yalnız saldıran savunmaları önceler, barikatı atlar', () => {
    const b = testBalance();
    const raid = input(
      b,
      [{ championId: 'dev', hps: [1200] }],
      [
        { id: 'barikat', type: 'barikat', x: 6, y: 10, level: 1 },
        { id: 'maden', type: 'altin_madeni', x: 6, y: 4 },
        { id: 'kule', type: 'okcu_kulesi', x: 14, y: 10, level: 1 },
      ],
    );
    const { frames } = stepRaid(b, raid, [drop(1, 0, 2, 10)], 1000);
    expect(firstHitBy(frames, 1).targetId).toBe('kule');
  });

  it('saldıran savunma yoksa dev en yakın yapıya gider', () => {
    const b = testBalance();
    const raid = input(
      b,
      [{ championId: 'dev', hps: [1200] }],
      [
        { id: 'barikat', type: 'barikat', x: 6, y: 10, level: 1 },
        { id: 'belediye', type: 'belediye', x: 22, y: 10 },
      ],
    );
    const { frames } = stepRaid(b, raid, [drop(1, 0, 2, 10)], 400);
    expect(firstHitBy(frames, 1).targetId).toBe('barikat');
  });

  it('goblin kaynak tesisini önceler, ona hızlı yürür ve çarpanla vurur; sonra normal', () => {
    const b = testBalance((t) => {
      t.buildings.oduncu!.hp = 60;
    });
    const goblin = b.champions.goblin!;
    let damageMul = 1;
    let speedBonus = 0;
    for (const t of goblin.traits) {
      if (t.kind === 'resourceDamage') damageMul = t.multiplier;
      if (t.kind === 'resourceApproachSpeed') speedBonus = t.speedBonus;
    }
    const raid = input(
      b,
      [{ championId: 'goblin', hps: [85] }],
      [
        { id: 'belediye', type: 'belediye', x: 8, y: 10 },
        { id: 'oduncu', type: 'oduncu', x: 20, y: 10 },
      ],
    );
    const { frames } = stepRaid(b, raid, [drop(1, 0, 2, 10)], 1000);
    const stepX = frames[1]!.units[0]!.x - frames[0]!.units[0]!.x;
    expect(stepX).toBeCloseTo(goblin.speed * (1 + speedBonus) * 0.05, 9);

    const hits = damages(frames);
    expect(hits[0]).toMatchObject({ targetId: 'oduncu', amount: goblin.damage * damageMul });
    const fell = frames.find((f) => f.structures[1]!.destroyed)!.tick;
    // Tesis yıkılınca belediyeye döner: normal hız, çarpansız hasar.
    const back = frames[fell + 1]!.units[0]!.x - frames[fell]!.units[0]!.x;
    expect(back).toBeCloseTo(-goblin.speed * 0.05, 9);
    expect(hits.find((h) => h.targetId === 'belediye')!.amount).toBe(goblin.damage);
  });

  it('barbarın bina çarpanı savunmalara da uygulanır', () => {
    const b = testBalance((t) => {
      t.champions.barbar!.speed = STILL;
    });
    const raid = input(
      b,
      [{ championId: 'barbar', hps: [180] }],
      [{ id: 'kule', type: 'okcu_kulesi', x: 4, y: 10, level: 1 }],
    );
    const { frames } = stepRaid(b, raid, [drop(1, 0, 2, 10)], 1);
    const barbar = b.champions.barbar!;
    expect(firstHitBy(frames, 1).amount).toBeCloseTo(
      barbar.damage * barbar.buildingDamageMultiplier,
      9,
    );
  });

  it('sancak emri trait önceliklerinin önüne geçer, yapı yıkılınca öncelik geri gelir', () => {
    const b = testBalance((t) => {
      t.defenses.barikat!.hp = 100;
    });
    const raid = input(
      b,
      [{ championId: 'dev', hps: [1200] }],
      [
        { id: 'barikat', type: 'barikat', x: 6, y: 16, level: 1 },
        { id: 'maden', type: 'altin_madeni', x: 6, y: 4 },
        { id: 'kule', type: 'okcu_kulesi', x: 14, y: 10, level: 1 },
      ],
    );
    const commands = [
      drop(1, 0, 2, 10),
      order(1, 0, { kind: 'structure', structureId: 'barikat' }),
    ];
    const { frames } = stepRaid(b, raid, commands, 1200);
    const targets = damages(frames)
      .filter((d) => d.sourceId === 1)
      .map((d) => d.targetId);
    const lastBarricade = targets.lastIndexOf('barikat');
    expect(targets.slice(0, lastBarricade + 1).every((t) => t === 'barikat')).toBe(true);
    expect(targets[lastBarricade + 1]).toBe('kule');
  });
});

describe('baskın: ganimet ve trait determinizmi', () => {
  it('aynı girdi + komutlar iki kez → aynı sonuç ve frame hash', () => {
    const b = testBalance();
    const raid = input(
      b,
      [
        { championId: 'barbar', hps: full(b, 'barbar', 6) },
        { championId: 'dev', hps: [1200, 700] },
        { championId: 'goblin', hps: full(b, 'goblin', 8) },
        { championId: 'okcu', hps: full(b, 'okcu', 4) },
      ],
      createDefaultVillage(b).structures,
    );
    const commands = [
      drop(1, 1, 2, 10),
      drop(10, 2, 1, 16),
      drop(20, 0, 2, 12),
      drop(30, 3, 2, 6),
      order(80, 0, { kind: 'structure', structureId: 'belediye' }),
    ];
    const a = runRaid(b, raid, commands);
    const c = runRaid(b, raid, commands);
    expect(stableHash(a.result)).toBe(stableHash(c.result));
    expect(stableHash(a.frames)).toBe(stableHash(c.frames));
  });
});
