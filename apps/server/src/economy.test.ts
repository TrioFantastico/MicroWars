import { balance, type Balance, type RaidResult, type Resources } from '@microwars/shared';
import { describe, expect, it } from 'vitest';
import { battleRewards, NO_RESOURCES, raidTransfers } from './economy.js';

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

describe('raidTransfers', () => {
  // Kurallar sabit oranlarla denenir; denge değişikliği testleri bozmaz.
  const testBalance: Balance = {
    ...balance,
    economy: {
      ...balance.economy,
      raidRealTransferRatio: 0.2,
      defenderMaxLossRatio: 0.05,
      conquestBonus: { gold: 500, wood: 250 },
    },
  };
  const raid = (loot: Resources, townHallDestroyed = false): RaidResult => ({
    endTick: 100,
    reason: 'timeout',
    structureDamage: {},
    destroyedStructureIds: [],
    townHallDestroyed,
    loot,
  });
  const rich: Resources = { gold: 100_000, wood: 100_000 };
  const attacker: Resources = { gold: 10, wood: 20 };
  const run = (result: RaidResult, defender: Resources) =>
    raidTransfers(result, attacker, defender, testBalance);

  it('ganimetin %20si savunmacıdan, gerisi sistemden gelir', () => {
    expect(run(raid({ gold: 2000, wood: 1500 }), rich)).toEqual({
      loot: { gold: 2000, wood: 1500 },
      fromDefender: { gold: 400, wood: 300 },
      fromSystem: { gold: 1600, wood: 1200 },
      conquestBonus: null,
      after: {
        attacker: { gold: 2010, wood: 1520 },
        defender: { gold: 99_600, wood: 99_700 },
      },
    });
  });

  it('kayıp kasanın %5i ile sınırlanır; farkı sistem öder, saldıranın kazancı azalmaz', () => {
    const transfers = run(raid({ gold: 2000, wood: 0 }), { gold: 1000, wood: 1000 });
    expect(transfers.fromDefender).toEqual({ gold: 50, wood: 0 });
    expect(transfers.fromSystem).toEqual({ gold: 1950, wood: 0 });
    expect(transfers.after.attacker.gold).toBe(attacker.gold + 2000);
    expect(transfers.after.defender).toEqual({ gold: 950, wood: 1000 });
  });

  it.each([
    ['sınırın altında', 8020, 400],
    ['tam sınırda', 8000, 400],
    ['sınırın üstünde', 7980, 399],
  ])('%s: 2000 ganimette kasa %i ise kayıp %i', (_label, gold, loss) => {
    const transfers = run(raid({ gold: 2000, wood: 0 }), { gold, wood: 0 });
    expect(transfers.fromDefender.gold).toBe(loss);
  });

  it('sınır altın ve oduna ayrı uygulanır', () => {
    const transfers = run(raid({ gold: 2000, wood: 1500 }), { gold: 100_000, wood: 100 });
    expect(transfers.fromDefender).toEqual({ gold: 400, wood: 5 });
  });

  it('boş veya %5i 1den küçük kasadan kayıp olmaz, ganimetin tamamı sistemden gelir', () => {
    for (const defender of [NO_RESOURCES, { gold: 19, wood: 19 }]) {
      const transfers = run(raid({ gold: 2000, wood: 1500 }), defender);
      expect(transfers.fromDefender).toEqual(NO_RESOURCES);
      expect(transfers.fromSystem).toEqual({ gold: 2000, wood: 1500 });
      expect(transfers.after.defender).toEqual(defender);
    }
  });

  it('kesirli ganimet aşağı yuvarlanır, paylar ganimete eşit kalır', () => {
    const transfers = run(raid({ gold: 1234.9, wood: 0.9 }), rich);
    expect(transfers.loot).toEqual({ gold: 1234, wood: 0 });
    expect(transfers.fromDefender).toEqual({ gold: 246, wood: 0 });
    expect(transfers.fromSystem).toEqual({ gold: 988, wood: 0 });
  });

  it('fetih bonusu ganimetten bağımsızdır ve savunmacıdan alınmaz', () => {
    const transfers = run(raid(NO_RESOURCES, true), rich);
    expect(transfers).toEqual({
      loot: NO_RESOURCES,
      fromDefender: NO_RESOURCES,
      fromSystem: NO_RESOURCES,
      conquestBonus: { gold: 500, wood: 250 },
      after: { attacker: { gold: 510, wood: 270 }, defender: rich },
    });
    const both = run(raid({ gold: 2000, wood: 0 }, true), rich);
    expect(both.fromDefender).toEqual({ gold: 400, wood: 0 });
    expect(both.after.attacker).toEqual({ gold: 2510, wood: 270 });
  });

  it('ganimetsiz ve fetihsiz baskın hiçbir bakiyeyi değiştirmez', () => {
    const { after, conquestBonus } = run(raid(NO_RESOURCES), rich);
    expect(after).toEqual({ attacker, defender: rich });
    expect(conquestBonus).toBeNull();
  });
});
