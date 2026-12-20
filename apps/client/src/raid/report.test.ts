import { describe, expect, it } from 'vitest';
import type { MatchReport } from '@microwars/shared';
import { defenderNoticeText, defenderReport, netResources, netText, reportRows } from './report';

const base: MatchReport = {
  winner: 0,
  battle: { winner: 0, reason: 'elimination', endTick: 1, slots: [[], []] } as never,
  raid: null,
  earned: { gold: 30, wood: 0 },
  defenderLoss: { gold: 0, wood: 0 },
  conquestBonus: null,
};

describe('reportRows', () => {
  it('baskın yoksa "Baskın yapılmadı", kayıp ve bonus satırı yok', () => {
    expect(reportRows(base, 0)).toEqual([
      'Savaş: kazandın',
      'Baskın yapılmadı',
      'Kazanılan: 30 altın, 0 odun',
    ]);
  });

  it('baskında özet, gerçek kayıp ayrı satır ve fetih bonusu; bakış açısına göre', () => {
    const report: MatchReport = {
      ...base,
      raid: {
        endTick: 9,
        reason: 'retreat',
        structureDamage: {},
        destroyedStructureIds: ['a', 'b'],
        townHallDestroyed: true,
        loot: { gold: 99, wood: 40 },
      },
      earned: { gold: 80.7, wood: 12 },
      defenderLoss: { gold: 25, wood: 5 },
      conquestBonus: { gold: 20, wood: 0 },
    };
    expect(reportRows(report, 0)).toEqual([
      'Savaş: kazandın',
      'Baskın: saldıran geri çekildi, 2 yapı yıkıldı, belediye düştü',
      'Kazanılan: 80 altın, 12 odun',
      'Rakibin gerçek kaybı: 25 altın, 5 odun',
      'Fetih bonusu: 20 altın, 0 odun',
    ]);
    expect(reportRows({ ...report, conquestBonus: null }, 1)).toContain(
      'Senin gerçek kaybın: 25 altın, 5 odun',
    );
    expect(reportRows({ ...report, conquestBonus: null }, 1)).toContain('Fetih bonusu: yok');
  });
});

describe('defenderNoticeText', () => {
  const raid = {
    endTick: 9,
    reason: 'timeout' as const,
    structureDamage: {},
    destroyedStructureIds: [],
    townHallDestroyed: false,
    loot: { gold: 0, wood: 0 },
  };
  it('baskın yoksa', () => {
    expect(defenderNoticeText(base)).toBe('Rakip baskın yapmadı');
  });
  it('kayıp yoksa', () => {
    expect(defenderNoticeText({ ...base, raid })).toBe('Köyün dayandı, kaybın yok');
  });
  it('kayıp varsa defenderLoss (aşağı yuvarlanır)', () => {
    expect(defenderNoticeText({ ...base, raid, defenderLoss: { gold: 25.9, wood: 5 } })).toBe(
      'Köyüne saldırıldı: -25 altın, -5 odun',
    );
  });
});

describe('defenderReport', () => {
  const raid = {
    endTick: 9,
    reason: 'retreat' as const,
    structureDamage: {},
    destroyedStructureIds: ['a'],
    townHallDestroyed: false,
    loot: { gold: 50, wood: 0 },
  };
  it('kazanan veya baskın yoksa null', () => {
    expect(defenderReport({ ...base, raid }, 0)).toBeNull();
    expect(defenderReport(base, 1)).toBeNull();
  });
  it('savunanda kayıp başlık, altında meydan ödülü', () => {
    const r = defenderReport(
      { ...base, raid, earned: { gold: 10, wood: 2 }, defenderLoss: { gold: 25, wood: 5 } },
      1,
    );
    expect(r).toEqual({
      headline: 'Kaybın: -25 altın, -5 odun',
      prize: 'Meydan ödülü: 10 altın, 2 odun',
      net: 'Net: -15 altın, -3 odun',
      rows: ['Savaş: kaybettin', 'Baskın: saldıran geri çekildi, 1 yapı yıkıldı'],
    });
  });
});

describe('netResources / netText', () => {
  it('kaynak başına kazanılan - kaybedilen, aşağı yuvarlanmış değerlerden', () => {
    expect(netResources({ gold: 30.9, wood: 2 }, { gold: 10.5, wood: 5 })).toEqual({
      gold: 20,
      wood: -3,
    });
  });
  it('artı/eksi işaretli, sıfır işaretsiz', () => {
    expect(netText({ gold: 20, wood: -3 })).toBe('Net: +20 altın, -3 odun');
    expect(netText({ gold: 0, wood: 0 })).toBe('Net: 0 altın, 0 odun');
  });
});
