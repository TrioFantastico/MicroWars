import { describe, expect, it } from 'vitest';
import { balance, TICK_MS } from '@microwars/shared';
import { createRng } from './rng.js';
import { stableHash } from './hash.js';

describe('rng', () => {
  it('aynı tohum aynı diziyi verir', () => {
    const a = createRng(42);
    const b = createRng(42);
    const seqA = Array.from({ length: 100 }, () => a.next());
    const seqB = Array.from({ length: 100 }, () => b.next());
    expect(seqA).toEqual(seqB);
    expect(seqA.every((n) => n >= 0 && n < 1)).toBe(true);
  });

  it('farklı tohum farklı dizi verir', () => {
    expect(createRng(1).next()).not.toBe(createRng(2).next());
  });

  it('int sınırlar içinde kalır', () => {
    const rng = createRng(7);
    for (let i = 0; i < 1000; i++) {
      const n = rng.int(3, 5);
      expect(n >= 3 && n <= 5).toBe(true);
    }
  });
});

describe('stableHash', () => {
  it('anahtar sırasından bağımsızdır', () => {
    expect(stableHash({ a: 1, b: [1, 2] })).toBe(stableHash({ b: [1, 2], a: 1 }));
    expect(stableHash({ a: 1 })).not.toBe(stableHash({ a: 2 }));
  });
});

describe('determinizm', () => {
  it('shared sözleşmesi okunabilir', () => {
    expect(TICK_MS).toBe(50);
    expect(balance.champions['barbar']?.behavior).toBe('melee');
  });

  // Parça A: aynı MatchInput + komutlar iki kez çalıştırılıp sonuç hash'leri karşılaştırılacak.
  it.todo("aynı girdi iki çalıştırmada aynı sonuç hash'ini verir");
});
