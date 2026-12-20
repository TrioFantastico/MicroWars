import { describe, expect, it } from 'vitest';
import { balance } from '../balance/index.js';
import { defaultPlacements } from './defaultPlacements.js';
import { applyLevel } from './level.js';
import { upgradeCost, upgradeStatMultiplier } from './upgrades.js';
import { createDefaultVillage } from './village.js';

// Ölçüler balance'tan: takım 0 yarısı y (height + neutralDepth) / 2 .. height, 3 eşit sıra bandı.
const arena = balance.arenas['acik_ova']!;
const squad = ['okcu', 'barbar', 'dev', 'goblin', 'barbar'].map((championId) => ({ championId }));
const HALF_START = (arena.height + arena.neutralDepth) / 2;
const BAND = (arena.height - arena.neutralDepth) / 2 / 3;
const FRONT = HALF_START + BAND / 2;
const MIDDLE = HALF_START + BAND * 1.5;
const BACK = HALF_START + BAND * 2.5;
const W = arena.width;

describe('defaultPlacements', () => {
  it('tank öne, melee ortaya, diğerleri arkaya; gruplar genişlikte eşit aralıkla ortalanır', () => {
    const result = defaultPlacements(
      { squad, placements: [], team: 0, arenaId: 'acik_ova' },
      balance,
    );
    expect(result).toEqual([
      { slot: 0, x: W / 4, y: BACK, count: 6 },
      { slot: 1, x: W / 4, y: MIDDLE, count: 10 },
      { slot: 2, x: W / 2, y: FRONT, count: 2 },
      { slot: 3, x: (W * 3) / 4, y: BACK, count: 8 },
      { slot: 4, x: (W * 3) / 4, y: MIDDLE, count: 10 },
    ]);
  });

  it('takım 1 için y aynalanır, x aynı kalır', () => {
    const bottom = defaultPlacements(
      { squad, placements: [], team: 0, arenaId: 'acik_ova' },
      balance,
    );
    const top = defaultPlacements({ squad, placements: [], team: 1, arenaId: 'acik_ova' }, balance);
    expect(top.map((p) => [p.slot, p.x, p.y])).toEqual(
      bottom.map((p) => [p.slot, p.x, arena.height - p.y]),
    );
    expect(top.every((p) => p.y < (arena.height - arena.neutralDepth) / 2)).toBe(true);
  });

  it('yalnızca yerleşmeyen askerleri koyar', () => {
    const placements = [
      { slot: 1, x: 5, y: MIDDLE, count: 4 },
      { slot: 1, x: 8, y: MIDDLE, count: 6 },
      { slot: 3, x: 5, y: BACK, count: 3 },
    ];
    const result = defaultPlacements({ squad, placements, team: 0, arenaId: 'acik_ova' }, balance);
    expect(result.find((p) => p.slot === 1)).toBeUndefined();
    expect(result.find((p) => p.slot === 3)?.count).toBe(5);
    // Orta sırada yalnızca slot 4 kaldı: tam ortada.
    expect(result.find((p) => p.slot === 4)).toMatchObject({ x: W / 2, y: MIDDLE });
  });

  it('bilinmeyen şampiyon veya arena hata verir', () => {
    expect(() =>
      defaultPlacements(
        { squad: [{ championId: 'yok' }], placements: [], team: 0, arenaId: 'acik_ova' },
        balance,
      ),
    ).toThrow();
    expect(() =>
      defaultPlacements({ squad, placements: [], team: 0, arenaId: 'yok' }, balance),
    ).toThrow();
  });
});

describe('createDefaultVillage', () => {
  it('sabit binalar ve varsayılan savunmaları içerir', () => {
    const village = createDefaultVillage(balance);
    expect(village).toMatchObject({ width: 30, height: 20 });
    expect(village.structures.map((s) => [s.type, s.x, s.y])).toEqual([
      ['belediye', 22, 10],
      ['altin_madeni', 14, 5],
      ['oduncu', 14, 15],
      ['okcu_kulesi', 17, 7],
      ['okcu_kulesi', 15, 10],
      ['barikat', 8, 10],
    ]);
  });

  it('savunmalar seviye 1, sabit binalar seviyesiz', () => {
    const { structures } = createDefaultVillage(balance);
    expect(structures.filter((s) => s.level === 1).map((s) => s.id)).toEqual([
      'okcu_kulesi_1',
      'okcu_kulesi_2',
      'barikat_1',
    ]);
    expect(structures.slice(0, 3).every((s) => s.level === undefined)).toBe(true);
  });

  it('balance verisini kopyalar, değiştirmez', () => {
    createDefaultVillage(balance).structures[0]!.x = 99;
    expect(balance.village.buildings[0]!.x).toBe(22);
  });
});

describe('yükseltmeler', () => {
  it('seviye başına +%10 toplamsal, en fazla seviye 3', () => {
    expect(upgradeStatMultiplier(1, balance)).toBe(1);
    expect(upgradeStatMultiplier(2, balance)).toBeCloseTo(1.1);
    expect(upgradeStatMultiplier(3, balance)).toBeCloseTo(1.2);
    expect(() => upgradeStatMultiplier(4, balance)).toThrow();
    expect(() => upgradeStatMultiplier(0, balance)).toThrow();
  });

  it('savunma odunla; seviye 2: 1500, seviye 3: 3000', () => {
    expect(upgradeCost('defense', 2, balance)).toEqual({ resource: 'wood', amount: 1500 });
    expect(upgradeCost('defense', 3, balance)).toEqual({ resource: 'wood', amount: 3000 });
    expect(() => upgradeCost('defense', 1, balance)).toThrow();
  });
});

describe('applyLevel', () => {
  const barbar = balance.champions['barbar']!;
  const havan = balance.defenses['havan']!;
  const barikat = balance.defenses['barikat']!;

  it('seviye 1 veya seviye yoksa değerler aynı kalır', () => {
    expect(applyLevel(barbar, 1, balance)).toEqual(barbar);
    expect(applyLevel(barbar, undefined, balance)).toEqual(barbar);
  });

  it('şampiyonda yalnızca can ve hasar büyür', () => {
    const lvl3 = applyLevel(barbar, 3, balance);
    expect(lvl3.hp).toBeCloseTo(180 * 1.2);
    expect(lvl3.damage).toBeCloseTo(32 * 1.2);
    expect({ ...lvl3, hp: barbar.hp, damage: barbar.damage }).toEqual(barbar);
  });

  it('savunmada can ve saldırı hasarı büyür, menzil ve aralık aynı', () => {
    const lvl2 = applyLevel(havan, 2, balance);
    expect(lvl2.hp).toBeCloseTo(900 * 1.1);
    expect(lvl2.attack?.damage).toBeCloseTo(90 * 1.1);
    expect(lvl2.attack?.range).toBe(havan.attack?.range);
    expect(lvl2.attack?.interval).toBe(havan.attack?.interval);
  });

  it('saldırısı olmayan savunmada yalnızca can büyür', () => {
    const lvl2 = applyLevel(barikat, 2, balance);
    expect(lvl2.hp).toBeCloseTo(1500 * 1.1);
    expect(lvl2.attack).toBeUndefined();
  });

  it('girdiyi değiştirmez, geçersiz seviyeyi reddeder', () => {
    applyLevel(barbar, 3, balance);
    expect(barbar.hp).toBe(180);
    expect(() => applyLevel(barbar, 4, balance)).toThrow();
    expect(() => applyLevel(barbar, 0, balance)).toThrow();
  });
});
