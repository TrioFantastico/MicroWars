import { describe, expect, it } from 'vitest';
import rawBalance from '../../data/balance.json' with { type: 'json' };
import { balance, parseBalance } from './index.js';

type Mutable = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** balance.json'un değiştirilebilir kopyası. */
function draft(): Mutable {
  return JSON.parse(JSON.stringify(rawBalance)) as Mutable;
}

describe('balance.json', () => {
  it('şemaya uyar', () => {
    expect(() => parseBalance(rawBalance)).not.toThrow();
  });

  it('şampiyonları içerir', () => {
    expect(Object.keys(balance.champions).sort()).toEqual([
      'barbar',
      'buyucu',
      'dev',
      'goblin',
      'kalkanci',
      'okcu',
    ]);
  });

  it('bilinmeyen alanı reddeder', () => {
    expect(() => parseBalance({ ...rawBalance, extra: 1 })).toThrow();
  });

  it('aoe şampiyonu splashRadius olmadan reddedilir', () => {
    const b = draft();
    delete b.champions.buyucu.splashRadius;
    expect(() => parseBalance(b)).toThrow(/splashRadius/);
  });

  it('splashDamageRatio 0-1 aralığı dışında reddedilir', () => {
    const b = draft();
    b.champions.buyucu.splashDamageRatio = 1.5;
    expect(() => parseBalance(b)).toThrow(/splashDamageRatio/);
    b.champions.buyucu.splashDamageRatio = 0.5;
    expect(parseBalance(b).champions['buyucu']!.splashDamageRatio).toBe(0.5);
  });

  it('guardAllies pozitif radius ister', () => {
    const withTrait = (trait: Mutable) => {
      const b = draft();
      b.champions.kalkanci.traits = [trait];
      return () => parseBalance(b);
    };
    expect(withTrait({ kind: 'guardAllies', radius: 4 })).not.toThrow();
    expect(withTrait({ kind: 'guardAllies' })).toThrow(/radius/);
    expect(withTrait({ kind: 'guardAllies', radius: 0 })).toThrow(/radius/);
  });
});

describe('ganimet', () => {
  it('tesis bazlı tam yıkım ganimeti: altın madeni 2000 altın, oduncu 1500 odun', () => {
    expect(balance.buildings['altin_madeni']).toMatchObject({
      resource: 'gold',
      lootAtFullDestruction: 2000,
    });
    expect(balance.buildings['oduncu']).toMatchObject({
      resource: 'wood',
      lootAtFullDestruction: 1500,
    });
  });

  it('belediye ganimet alanı taşıyamaz', () => {
    const b = draft();
    b.buildings.belediye.lootAtFullDestruction = 100;
    expect(() => parseBalance(b)).toThrow();
  });

  it('kaynak tesisi ganimet değeri olmadan reddedilir', () => {
    const b = draft();
    delete b.buildings.oduncu.lootAtFullDestruction;
    expect(() => parseBalance(b)).toThrow();
  });
});

describe('köy', () => {
  it('giriş şeridine yapı konamaz', () => {
    const b = draft();
    b.village.defaultDefenses[0].x = 2;
    expect(() => parseBalance(b)).toThrow(/giriş şeridi/);
  });

  it('bilinmeyen yapı türü reddedilir', () => {
    const b = draft();
    b.village.defaultDefenses[0].type = 'kale';
    expect(() => parseBalance(b)).toThrow(/bilinmeyen yapı/);
  });

  it('yinelenen id reddedilir', () => {
    const b = draft();
    b.village.defaultDefenses[1].id = b.village.defaultDefenses[0].id;
    expect(() => parseBalance(b)).toThrow(/yinelenen/);
  });

  it('her sabit bina tam bir kez olmalı', () => {
    const b = draft();
    b.village.buildings.pop();
    expect(() => parseBalance(b)).toThrow(/tam bir kez/);
  });

  it('her savunma türünün sayı sınırı olmalı, bilinmeyen tür sınırı olmamalı', () => {
    const missing = draft();
    delete missing.village.maxDefenses.havan;
    expect(() => parseBalance(missing)).toThrow(/maxDefenses|savunma türleri/);
    const unknown = draft();
    unknown.village.maxDefenses.kale = 1;
    expect(() => parseBalance(unknown)).toThrow(/savunma türleri/);
  });

  it('her yapının boyutu olmalı', () => {
    const b = draft();
    delete b.defenses.havan.size;
    expect(() => parseBalance(b)).toThrow();
    const zero = draft();
    zero.buildings.belediye.size.w = 0;
    expect(() => parseBalance(zero)).toThrow();
  });
});

describe('kilit açma', () => {
  it('barbar, okçu, goblin başta açık; dev 1500, kalkancı 2500, büyücü 3000 altın', () => {
    const costs = Object.fromEntries(
      Object.entries(balance.champions).map(([id, c]) => [id, c.unlockCost]),
    );
    expect(costs).toEqual({
      barbar: 0,
      okcu: 0,
      goblin: 0,
      dev: 1500,
      buyucu: 3000,
      kalkanci: 2500,
    });
  });

  it('başlangıç altını 1500', () => {
    expect(balance.economy.startingGold).toBe(1500);
  });

  it('unlockCost eksikse reddedilir', () => {
    const b = draft();
    delete b.champions.dev.unlockCost;
    expect(() => parseBalance(b)).toThrow();
  });

  it('şampiyon yükseltme bedeli alanı artık yok', () => {
    const b = draft();
    b.upgrades.champion = { resource: 'gold', costByLevel: { '2': 1500, '3': 3000 } };
    expect(() => parseBalance(b)).toThrow();
  });
});

describe('yükseltme şeması', () => {
  it('seviye bedeli eksikse reddedilir', () => {
    const b = draft();
    delete b.upgrades.defense.costByLevel['3'];
    expect(() => parseBalance(b)).toThrow(/seviye anahtarları/);
  });
});
