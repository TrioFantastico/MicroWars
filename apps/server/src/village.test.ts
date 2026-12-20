import { balance, createDefaultVillage, type VillageStructure } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import {
  moveDefenses,
  readStoredVillage,
  resetVillage,
  splitVillage,
  upgradeDefense,
} from './village.js';

const village = createDefaultVillage(balance);
const { buildings, defenses } = splitVillage(village.structures, balance);
/** Verilen türdeki savunması değiştirilmiş varsayılan liste. */
const withDefense = (type: string, change: Partial<VillageStructure>) =>
  defenses.map((d) => (d.type === type ? { ...d, ...change } : d));

describe('readStoredVillage', () => {
  it('varsayılan köy geçer ve aynen döner', () => {
    expect(readStoredVillage({ buildings, defenses }, balance)).toEqual({
      ok: true,
      value: village,
    });
  });

  it('yükseltilmiş savunmalar seviyesini korur', () => {
    const upgraded = withDefense('havan', { level: 3 });
    const result = readStoredVillage({ buildings, defenses: upgraded }, balance);
    expect(result).toMatchObject({ ok: true, value: { structures: [...buildings, ...upgraded] } });
  });

  it.each<[string, unknown, unknown]>([
    ['eski kule konumu', buildings, withDefense('okcu_kulesi', { x: 16, y: 7 })],
    ['eksik bina', buildings.slice(1), defenses],
    ['liste değil', buildings, null],
    ['bozuk öğe', buildings, [null]],
  ])('geçmez: %s', (_label, storedBuildings, storedDefenses) => {
    const stored = { buildings: storedBuildings, defenses: storedDefenses };
    expect(readStoredVillage(stored, balance)).toMatchObject({ ok: false });
  });
});

describe('resetVillage', () => {
  it('konumlar varsayılandan, seviyeler yapı id’sine göre kayıttan gelir', () => {
    const levels: Record<string, number> = { okcu_kulesi: 3, havan: 2, barikat: 1 };
    // Ters sıra: seviye listedeki yere göre değil id'ye göre eşleşmeli.
    const old = defenses.map((d) => ({ ...d, x: 16, y: 7, level: levels[d.type] })).reverse();
    const reset = resetVillage(old, balance);
    expect(reset).toEqual({
      ...village,
      structures: [...buildings, ...defenses.map((d) => ({ ...d, level: levels[d.type] }))],
    });
    expect(readStoredVillage(splitVillage(reset.structures, balance), balance).ok).toBe(true);
  });

  it.each<[string, unknown]>([
    ['liste değil', null],
    ['bozuk öğe', [null, 5]],
    ['geçersiz seviye', defenses.map((d, i) => ({ ...d, level: ['2', 0, 1.5][i] }))],
    ['tanınmayan id', [{ ...defenses[0]!, id: 'eski_kule', level: 3 }]],
  ])('okunamayan seviye 1 olur: %s', (_label, stored) => {
    expect(resetVillage(stored, balance)).toEqual(village);
  });

  it('seviye en fazla maxLevel olur', () => {
    const { maxLevel } = balance.upgrades;
    const old = withDefense('havan', { level: maxLevel + 1 });
    expect(resetVillage(old, balance).structures).toEqual([
      ...buildings,
      ...withDefense('havan', { level: maxLevel }),
    ]);
  });
});

describe('moveDefenses', () => {
  const upgraded = {
    ...village,
    structures: [...buildings, ...withDefense('havan', { level: 2 })],
  };

  it('konumu değiştirir, binalara dokunmaz', () => {
    const moved = withDefense('barikat', { x: 9, y: 12 });
    expect(moveDefenses(village, moved, balance)).toEqual({
      ok: true,
      value: { ...village, structures: [...buildings, ...moved] },
    });
  });

  it.each([undefined, 1, 2])('seviye kayıttan yazılır (yollanan: %s)', (level) => {
    const result = moveDefenses(upgraded, withDefense('havan', { level }), balance);
    expect(result).toEqual({ ok: true, value: upgraded });
  });

  it.each<[string, unknown, string]>([
    ['liste değil', { 0: defenses[0] }, 'savunma listesi bekleniyor'],
    ['sahip olunandan yüksek seviye', withDefense('havan', { level: 3 }), 'seviyesi en fazla 2'],
    ['eksik savunma', defenses.slice(1), `savunma eksik: ${defenses[0]!.id}`],
    ['giriş şeridi', withDefense('barikat', { x: 2 }), 'giriş şeridine'],
    ['çakışma', withDefense('barikat', { x: 22, y: 10 }), 'çakışıyor'],
    [
      'sahip olunmayan id',
      withDefense('barikat', { id: 'barikat_2' }),
      'sahip olunmayan savunma: barikat_2',
    ],
    ['bina eklemek', [...defenses, { ...buildings[0]!, id: 'belediye_2' }], 'sabit bina'],
  ])('reddeder: %s', (_label, input, error) => {
    const result = moveDefenses(upgraded, input, balance);
    expect(result).toEqual({ ok: false, error: expect.stringContaining(error) as string });
  });

  it('iki savunmanın türü takas edilemez (seviye başka türe geçerdi)', () => {
    const swap: Record<string, string> = { havan: 'barikat', barikat: 'havan' };
    const swapped = defenses.map((d) => ({ ...d, type: swap[d.type] ?? d.type }));
    expect(moveDefenses(upgraded, swapped, balance)).toEqual({
      ok: false,
      error: expect.stringContaining('türü değişemez') as string,
    });
  });
});

describe('upgradeDefense', () => {
  const { maxLevel, defense } = balance.upgrades;
  const withHavan = (level?: number) => ({
    ...village,
    structures: [...buildings, ...withDefense('havan', { level })],
  });
  const havanId = defenses.find((d) => d.type === 'havan')!.id;

  it.each([
    [undefined, 2],
    [1, 2],
    [2, 3],
  ])('seviye %s → %i; bedel balance’tan, diğer yapılar aynı kalır', (from, to) => {
    expect(upgradeDefense(withHavan(from), havanId, balance)).toEqual({
      ok: true,
      village: withHavan(to),
      cost: { resource: defense.resource, amount: defense.costByLevel[String(to)] },
    });
  });

  it('azami seviyeyi aşmaz', () => {
    expect(upgradeDefense(withHavan(maxLevel), havanId, balance)).toEqual({
      ok: false,
      error: 'maxLevel',
    });
  });

  it.each([buildings[0]!.id, 'yok', ''])('savunma değil: "%s"', (id) => {
    expect(upgradeDefense(village, id, balance)).toEqual({ ok: false, error: 'unknownDefense' });
  });
});
