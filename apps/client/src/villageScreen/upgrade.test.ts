import { describe, expect, it } from 'vitest';
import { balance, upgradeCost, upgradeStatMultiplier } from '@microwars/shared';
import { defenseUpgradeInfo, formatStatChange, upgradeErrorText } from './upgrade';

const tower = { id: 'okcu_kulesi_1', type: 'okcu_kulesi', x: 17, y: 7 };
const wall = { id: 'barikat_1', type: 'barikat', x: 8, y: 10 };
const rich = { gold: 0, wood: 1_000_000, unlockedChampions: [] };
const poor = { gold: 0, wood: 0, unlockedChampions: [] };

describe('defenseUpgradeInfo', () => {
  it('seviyesiz savunma 1; sonraki seviyenin hasar ve can farkı ile bedeli balance.json’dan', () => {
    const info = defenseUpgradeInfo(tower, rich, false);
    const stats = balance.defenses.okcu_kulesi!;
    const m = upgradeStatMultiplier(2, balance);
    expect(info.level).toBe(1);
    expect(info.maxLevel).toBe(balance.upgrades.maxLevel);
    expect(info.next?.stats).toEqual([
      { label: 'Hasar', from: stats.attack!.damage, to: stats.attack!.damage * m },
      { label: 'Can', from: stats.hp, to: stats.hp * m },
    ]);
    expect(info.next?.cost).toEqual(upgradeCost('defense', 2, balance));
    expect(info.blocked).toBeNull();
  });

  it('saldırısız savunmada yalnız can', () => {
    const info = defenseUpgradeInfo({ ...wall, level: 2 }, rich, false);
    expect(info.next?.stats.map((s) => s.label)).toEqual(['Can']);
    expect(info.next?.cost).toEqual(upgradeCost('defense', 3, balance));
  });

  it('azami seviyede sonraki seviye yok ve kapalı', () => {
    const info = defenseUpgradeInfo({ ...tower, level: balance.upgrades.maxLevel }, rich, false);
    expect(info.next).toBeNull();
    expect(info.blocked).toBe('Azami seviyede');
  });

  it('odun yetmezse kapalı, neden bedeli söyler', () => {
    const amount = upgradeCost('defense', 2, balance).amount;
    const info = defenseUpgradeInfo(tower, { ...poor, wood: amount - 1 }, false);
    expect(info.blocked).toBe(`Yetersiz odun: ${amount} gerekli, ${amount - 1} var`);
    expect(defenseUpgradeInfo(tower, { ...poor, wood: amount }, false).blocked).toBeNull();
  });

  it('kaydedilmemiş taşıma varsa kapalı', () => {
    expect(defenseUpgradeInfo(tower, rich, true).blocked).toBe('Önce taşımayı kaydet');
  });
});

describe('upgradeErrorText', () => {
  it('bilinen kodlar Türkçe, bilinmeyen kodda sunucu mesajı', () => {
    expect(upgradeErrorText({ code: 'insufficientWood', message: 'x' })).toBe('Odun yetmiyor');
    expect(upgradeErrorText({ code: 'maxLevel', message: 'x' })).toBe(
      'Savunma zaten azami seviyede',
    );
    expect(upgradeErrorText({ code: 'http', message: 'HTTP 500' })).toBe('HTTP 500');
  });
});

describe('formatStatChange', () => {
  it('tam sayıya yuvarlar', () => {
    expect(formatStatChange({ label: 'Can', from: 800, to: 880.0000000001 })).toBe(
      'Can: 800 → 880',
    );
  });
});
