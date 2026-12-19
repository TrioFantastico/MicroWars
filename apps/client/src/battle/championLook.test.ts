import { describe, expect, it } from 'vitest';
import { CHAMPION_FILLS, championLook, DEFAULT_LOOK } from './championLook';

const known = ['barbar', 'okcu', 'dev'];

describe('championLook', () => {
  it('bilinen şampiyonlara ayrı renk ve baş harf', () => {
    expect(championLook('barbar', known)).toEqual({ fill: CHAMPION_FILLS[0], initial: 'B' });
    expect(championLook('okcu', known).fill).not.toBe(championLook('dev', known).fill);
    expect(championLook('dev', known).initial).toBe('D');
  });

  it('bilinmeyen şampiyonda varsayılan görünüm', () => {
    expect(championLook('yok', known)).toBe(DEFAULT_LOOK);
  });
});
