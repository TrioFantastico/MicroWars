import { describe, expect, it } from 'vitest';
import { mixColor } from './theme';

describe('mixColor', () => {
  it('uçlarda kaynak renkleri, ortada kanal ortalamasını verir', () => {
    expect(mixColor(0x000000, 0xffffff, 0)).toBe(0x000000);
    expect(mixColor(0x000000, 0xffffff, 1)).toBe(0xffffff);
    expect(mixColor(0x204060, 0x406080, 0.5)).toBe(0x305070);
  });
});
