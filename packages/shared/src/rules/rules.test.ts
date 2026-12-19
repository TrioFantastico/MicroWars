import { describe, expect, it } from 'vitest';
import { balance } from '../balance/index.js';
import { defaultPlacements } from './defaultPlacements.js';
import { upgradeCost, upgradeStatMultiplier } from './upgrades.js';
import { createDefaultVillage } from './village.js';

// Açık ova: 40x24, tarafsız şerit 4 → takım 0 yarısı y 14..24, sıra bantları 10/3 derinlikte.
const squad = ['okcu', 'barbar', 'dev', 'goblin', 'barbar'];
const FRONT = 14 + 10 / 6;
const MIDDLE = 14 + 5;
const BACK = 14 + 50 / 6;

describe('defaultPlacements', () => {
  it('tank öne, melee ortaya, diğerleri arkaya; gruplar genişlikte eşit aralıkla ortalanır', () => {
    const result = defaultPlacements(
      { squad, placements: [], team: 0, arenaId: 'acik_ova' },
      balance,
    );
    expect(result).toEqual([
      { slot: 0, x: 10, y: BACK, count: 6 },
      { slot: 1, x: 10, y: MIDDLE, count: 10 },
      { slot: 2, x: 20, y: FRONT, count: 2 },
      { slot: 3, x: 30, y: BACK, count: 8 },
      { slot: 4, x: 30, y: MIDDLE, count: 10 },
    ]);
  });

  it('takım 1 için y aynalanır, x aynı kalır', () => {
    const bottom = defaultPlacements(
      { squad, placements: [], team: 0, arenaId: 'acik_ova' },
      balance,
    );
    const top = defaultPlacements({ squad, placements: [], team: 1, arenaId: 'acik_ova' }, balance);
    expect(top.map((p) => [p.slot, p.x, p.y])).toEqual(bottom.map((p) => [p.slot, p.x, 24 - p.y]));
    expect(top.every((p) => p.y < 10)).toBe(true);
  });

  it('yalnızca yerleşmeyen askerleri koyar', () => {
    const placements = [
      { slot: 1, x: 5, y: 20, count: 4 },
      { slot: 1, x: 8, y: 20, count: 6 },
      { slot: 3, x: 5, y: 22, count: 3 },
    ];
    const result = defaultPlacements({ squad, placements, team: 0, arenaId: 'acik_ova' }, balance);
    expect(result.find((p) => p.slot === 1)).toBeUndefined();
    expect(result.find((p) => p.slot === 3)?.count).toBe(5);
    // Orta sırada yalnızca slot 4 kaldı: tam ortada.
    expect(result.find((p) => p.slot === 4)).toMatchObject({ x: 20, y: MIDDLE });
  });

  it('bilinmeyen şampiyon veya arena hata verir', () => {
    expect(() =>
      defaultPlacements({ squad: ['yok'], placements: [], team: 0, arenaId: 'acik_ova' }, balance),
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
      ['okcu_kulesi', 16, 7],
      ['havan', 18, 10],
      ['barikat', 8, 10],
    ]);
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

  it('şampiyon altınla, savunma odunla; seviye 2: 1500, seviye 3: 3000', () => {
    expect(upgradeCost('champion', 2, balance)).toEqual({ resource: 'gold', amount: 1500 });
    expect(upgradeCost('defense', 3, balance)).toEqual({ resource: 'wood', amount: 3000 });
    expect(() => upgradeCost('champion', 1, balance)).toThrow();
  });
});
