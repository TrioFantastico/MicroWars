import { describe, expect, it } from 'vitest';
import { createDefaultVillage, type SimFrame } from '@microwars/shared';
import { stableHash } from '../hash.js';
import { runRaid } from './run.js';
import { damages, drop, full, input, order, retreat, stepRaid, testBalance } from './testing.js';

const unitAt = (frames: SimFrame[], tick: number, id = 1) =>
  frames[tick - 1]!.units.find((u) => u.id === id)!;

describe('baskın: sancak emri', () => {
  it('yapı emri: emirdeki yapı yıkılana kadar hedeflenir, sonra en yakın yapıya dönülür', () => {
    const b = testBalance((t) => {
      t.buildings.altin_madeni!.hp = 50;
    });
    const raid = input(
      b,
      [{ championId: 'barbar', hps: [180] }],
      [
        { id: 'oduncu', type: 'oduncu', x: 8, y: 10 },
        { id: 'maden', type: 'altin_madeni', x: 8, y: 3 },
      ],
    );
    const commands = [drop(1, 0, 2, 10), order(2, 0, { kind: 'structure', structureId: 'maden' })];
    const { frames } = stepRaid(b, raid, commands, 600);
    const targets = damages(frames).map((d) => d.targetId);
    const lastMine = targets.lastIndexOf('maden');
    expect(targets.slice(0, lastMine + 1).every((t) => t === 'maden')).toBe(true);
    expect(targets[lastMine + 1]).toBe('oduncu');
  });

  it('konum emri: yolda saldırmadan düz yürür (yapı içinden geçer), varınca otomatik hedeflemeye döner', () => {
    const b = testBalance();
    const raid = input(
      b,
      [{ championId: 'barbar', hps: [180] }],
      [
        { id: 'barikat_1', type: 'barikat', x: 8, y: 10 },
        { id: 'belediye', type: 'belediye', x: 22, y: 10 },
      ],
    );
    const commands = [drop(1, 0, 2, 10), order(1, 0, { kind: 'position', x: 14, y: 10 })];
    const { frames } = stepRaid(b, raid, commands, 400);
    // Varış: emir noktasına unitRadius kadar yaklaşmak.
    const arrival = frames.findIndex((f) => f.units[0]!.x >= 14 - b.battle.unitRadius - 1e-9) + 1;
    expect(arrival).toBeGreaterThan(0);
    const path = frames.slice(0, arrival).map((f) => f.units[0]!);
    // Barikatın (x 7..9) içinden geçti, y hiç değişmedi, yolda saldırı yok.
    expect(path.some((u) => u.x > 7 && u.x < 9)).toBe(true);
    expect(path.every((u) => u.y === 10 && u.state === 'moving')).toBe(true);
    expect(damages(frames).every((d) => d.tick > arrival)).toBe(true);
    // Varıştan sonra en yakın yapı barikat (kenara 5, belediyeye 6).
    expect(damages(frames)[0]!.targetId).toBe('barikat_1');
  });

  it('konum emri grup dizilişini korur', () => {
    const b = testBalance();
    const raid = input(
      b,
      [{ championId: 'barbar', hps: full(b, 'barbar', 4) }],
      [{ id: 'belediye', type: 'belediye', x: 22, y: 10 }],
    );
    const commands = [drop(1, 0, 2, 10), order(2, 0, { kind: 'position', x: 12, y: 16 })];
    const { frames } = stepRaid(b, raid, commands, 40);
    const offsets = (tick: number) => {
      const units = frames[tick - 1]!.units;
      return units.map((u) => [u.x - units[0]!.x, u.y - units[0]!.y]);
    };
    const before = offsets(1);
    offsets(40).forEach(([dx, dy], i) => {
      expect(dx).toBeCloseTo(before[i]![0]!, 9);
      expect(dy).toBeCloseTo(before[i]![1]!, 9);
    });
    expect(unitAt(frames, 40).y).toBeGreaterThan(unitAt(frames, 2).y);
  });

  it('toplam 2 hak; geçersiz emir hak tüketmez', () => {
    const b = testBalance();
    const raid = input(
      b,
      [
        { championId: 'barbar', hps: [180] },
        { championId: 'okcu', hps: [90] },
      ],
      [{ id: 'belediye', type: 'belediye', x: 22, y: 10 }],
    );
    const commands = [
      drop(1, 0, 2, 10),
      order(2, 1, { kind: 'position', x: 2, y: 2 }), // inmemiş slot
      order(2, 0, { kind: 'structure', structureId: 'yok' }), // bilinmeyen yapı
      order(2, 0, { kind: 'position', x: 40, y: 10 }), // köy dışı
      order(3, 0, { kind: 'position', x: 2, y: 2 }), // 1. hak: yukarı
      order(10, 0, { kind: 'position', x: 2, y: 18 }), // 2. hak: aşağı
      order(20, 0, { kind: 'position', x: 2, y: 2 }), // hak bitti: yok sayılır
    ];
    const { frames } = stepRaid(b, raid, commands, 30);
    expect(unitAt(frames, 2).y).toBe(10);
    expect(unitAt(frames, 4).y).toBeLessThan(unitAt(frames, 3).y);
    expect(unitAt(frames, 12).y).toBeGreaterThan(unitAt(frames, 11).y);
    expect(unitAt(frames, 22).y).toBeGreaterThan(unitAt(frames, 21).y);
  });

  it('yıkılmış yapıya emir geçersizdir', () => {
    const b = testBalance((t) => {
      t.buildings.altin_madeni!.hp = 30;
    });
    const raid = input(
      b,
      [{ championId: 'barbar', hps: [180] }],
      [
        { id: 'maden', type: 'altin_madeni', x: 6, y: 10 },
        { id: 'belediye', type: 'belediye', x: 22, y: 10 },
      ],
    );
    const { frames } = stepRaid(b, raid, [drop(1, 0, 2, 10)], 400);
    const fell = frames.find((f) => f.structures[0]!.destroyed)!.tick;
    const commands = [
      drop(1, 0, 2, 10),
      order(fell + 1, 0, { kind: 'structure', structureId: 'maden' }), // geçersiz
      order(fell + 2, 0, { kind: 'position', x: 6, y: 2 }), // 1. hak
      order(fell + 3, 0, { kind: 'position', x: 6, y: 18 }), // 2. hak (geçersiz hak tüketseydi yok sayılırdı)
    ];
    const after = stepRaid(b, raid, commands, fell + 6).frames;
    expect(unitAt(after, fell + 5).y).toBeGreaterThan(unitAt(after, fell + 4).y);
  });
});

describe('baskın: geri çekilme', () => {
  it('o tick biter, o tick simüle edilmez, o ana kadarki hasar korunur', () => {
    const b = testBalance();
    const raid = input(
      b,
      [{ championId: 'barbar', hps: [180] }],
      [{ id: 'maden', type: 'altin_madeni', x: 6, y: 10 }],
    );
    const run = runRaid(b, raid, [drop(1, 0, 2, 10), retreat(200)]);
    expect(run.result.reason).toBe('retreat');
    expect(run.result.endTick).toBe(200);
    expect(run.frames).toHaveLength(200);
    expect(run.frames[199]!.units).toEqual(run.frames[198]!.units);
    expect(run.frames[199]!.events).toEqual([]);
    const dealt = damages(run.frames).reduce((sum, d) => sum + d.amount, 0);
    expect(dealt).toBeGreaterThan(0);
    expect(run.result.structureDamage.maden).toBeCloseTo(dealt, 9);
  });

  it('bırakmadan önce de geri çekilinebilir (vazgeçme)', () => {
    const b = testBalance();
    const raid = input(
      b,
      [{ championId: 'barbar', hps: [180] }],
      createDefaultVillage(b).structures,
    );
    expect(runRaid(b, raid, [retreat(1)]).result).toMatchObject({
      reason: 'retreat',
      endTick: 1,
      destroyedStructureIds: [],
    });
  });
});

describe('baskın: sancak + geri çekilme determinizmi', () => {
  it('aynı girdi + komutlar iki kez → aynı sonuç ve frame hash', () => {
    const b = testBalance();
    const raid = input(
      b,
      [
        { championId: 'barbar', hps: full(b, 'barbar', 6) },
        { championId: 'dev', hps: [1200, 700] },
        { championId: 'goblin', hps: full(b, 'goblin', 8) },
      ],
      createDefaultVillage(b).structures,
    );
    const commands = [
      drop(1, 1, 2, 10),
      drop(10, 0, 2, 12),
      drop(20, 2, 1, 4),
      order(40, 2, { kind: 'structure', structureId: 'oduncu' }),
      order(60, 0, { kind: 'position', x: 12, y: 10 }),
      retreat(500),
    ];
    const a = runRaid(b, raid, commands);
    const c = runRaid(b, raid, commands);
    expect(stableHash(a.result)).toBe(stableHash(c.result));
    expect(stableHash(a.frames)).toBe(stableHash(c.frames));
  });
});
