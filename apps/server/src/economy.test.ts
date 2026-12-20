import { balance } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { battleRewards, NO_RESOURCES } from './economy.js';

const { battleWin, battleLoss } = balance.economy;

describe('battleRewards', () => {
  it('kazanan ve kaybeden ödülü balance değerleridir', () => {
    expect(battleRewards(0, [false, false], balance)).toEqual([battleWin, battleLoss]);
    expect(battleRewards(1, [false, false], balance)).toEqual([battleLoss, battleWin]);
  });

  it('çıkan oyuncu kazansa da ödül almaz, diğerinin ödülü değişmez', () => {
    expect(battleRewards(0, [true, false], balance)).toEqual([NO_RESOURCES, battleLoss]);
    expect(battleRewards(0, [false, true], balance)).toEqual([battleWin, NO_RESOURCES]);
    expect(battleRewards(1, [true, true], balance)).toEqual([NO_RESOURCES, NO_RESOURCES]);
  });
});
