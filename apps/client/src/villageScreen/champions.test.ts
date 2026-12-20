import { describe, expect, it } from 'vitest';
import { balance } from '@microwars/shared';
import { championUnlockRows, unlockErrorText } from './champions';

const ids = Object.keys(balance.champions);
const priced = Object.entries(balance.champions).find(([, c]) => c.unlockCost > 0)!;
const [pricedId, { unlockCost }] = priced;

describe('championUnlockRows', () => {
  it('balance’taki her şampiyon, bedel unlockCost’tan', () => {
    const rows = championUnlockRows({ gold: 0, wood: 0, unlockedChampions: [] });
    expect(rows.map((r) => r.id)).toEqual(ids);
    expect(rows.find((r) => r.id === pricedId)?.cost).toBe(unlockCost);
  });

  it('açık şampiyon engelsiz; altın yetmezse neden, yetince engel yok', () => {
    const open = championUnlockRows({ gold: 0, wood: 0, unlockedChampions: [pricedId] });
    expect(open.find((r) => r.id === pricedId)).toMatchObject({ unlocked: true, blocked: null });

    const poor = championUnlockRows({ gold: unlockCost - 1, wood: 0, unlockedChampions: [] });
    expect(poor.find((r) => r.id === pricedId)?.blocked).toBe(
      `Altın yetmiyor: ${unlockCost} gerekli, ${unlockCost - 1} var`,
    );

    const rich = championUnlockRows({ gold: unlockCost, wood: 0, unlockedChampions: [] });
    expect(rich.find((r) => r.id === pricedId)).toMatchObject({ unlocked: false, blocked: null });
  });
});

describe('unlockErrorText', () => {
  it('bilinen kod Türkçe, bilinmeyende sunucu mesajı', () => {
    expect(unlockErrorText({ code: 'insufficientGold', message: 'x' })).toBe('Altın yetmiyor');
    expect(unlockErrorText({ code: 'alreadyUnlocked', message: 'x' })).toBe('Şampiyon zaten açık');
    expect(unlockErrorText({ code: 'internal', message: 'Sunucu hatası' })).toBe('Sunucu hatası');
  });
});
