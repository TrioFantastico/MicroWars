import { describe, expect, it } from 'vitest';
import rawBalance from '../../data/balance.json' with { type: 'json' };
import { balance, parseBalance } from './index.js';

describe('balance.json', () => {
  it('şemaya uyar', () => {
    expect(() => parseBalance(rawBalance)).not.toThrow();
  });

  it('MVP şampiyonlarını içerir', () => {
    expect(Object.keys(balance.champions).sort()).toEqual([
      'barbar',
      'buyucu',
      'dev',
      'goblin',
      'okcu',
    ]);
  });

  it('bilinmeyen alanı reddeder', () => {
    expect(() => parseBalance({ ...rawBalance, extra: 1 })).toThrow();
  });

  it('aoe şampiyonu splashRadius olmadan reddedilir', () => {
    const broken = JSON.parse(JSON.stringify(rawBalance)) as {
      champions: Record<string, Record<string, unknown>>;
    };
    delete broken.champions['buyucu']!['splashRadius'];
    expect(() => parseBalance(broken)).toThrow(/splashRadius/);
  });
});
