import { describe, expect, it } from 'vitest';
import { balance } from '@microwars/shared';
import { impactSoon } from '../battle/meteorEvent';
import { COLLAPSE_FX, collapseIntensity, METEOR_FX } from './impactConfig';
import { prefersReducedMotion, ShakeArbiter } from './shake';

describe('ShakeArbiter', () => {
  it('sarsıntılar toplanmaz, en güçlüsü geçerli ve söner', () => {
    const s = new ShakeArbiter();
    expect(s.request(0, 400, 8)).toBe(true);
    expect(s.strength(200)).toBeCloseTo(4);
    // Zayıf istek güçlüyü bozmaz.
    expect(s.request(200, 100, 1)).toBe(false);
    expect(s.strength(200)).toBeCloseTo(4);
    // Kalan güçten büyük istek yerini alır (toplanmaz).
    expect(s.request(200, 250, 6)).toBe(true);
    expect(s.strength(200)).toBe(6);
    expect(s.strength(450)).toBe(0);
    const o = s.offset(450, () => 0.9);
    expect(o).toEqual({ x: 0, y: 0 });
  });

  it('kayma güç sınırında', () => {
    const s = new ShakeArbiter();
    s.request(0, 100, 5);
    const o = s.offset(0, () => 0.999);
    expect(Math.abs(o.x)).toBeLessThanOrEqual(5);
  });
});

describe('hareketi azalt', () => {
  it('açıksa true, yoksa veya hata verirse false', () => {
    expect(prefersReducedMotion(() => ({ matches: true }))).toBe(true);
    expect(prefersReducedMotion(() => ({ matches: false }))).toBe(false);
    expect(prefersReducedMotion(undefined)).toBe(false);
    expect(
      prefersReducedMotion(() => {
        throw new Error('yok');
      }),
    ).toBe(false);
  });
});

describe('bina yıkılma şiddeti', () => {
  it('alanla artar, en büyük yapı (belediye) 1', () => {
    const area = (id: string) => {
      const s = balance.buildings[id]?.size ?? balance.defenses[id]!.size;
      return s.w * s.h;
    };
    const ids = [...Object.keys(balance.buildings), ...Object.keys(balance.defenses)];
    const biggest = ids.reduce((a, b) => (area(b) > area(a) ? b : a));
    expect(collapseIntensity(area(biggest))).toBe(1);
    expect(collapseIntensity(1)).toBe(COLLAPSE_FX.minIntensity);
    expect(collapseIntensity(9)).toBeGreaterThan(collapseIntensity(4));
  });
});

describe('meteor değerleri', () => {
  it('parlama en fazla 80 ms ve alfa 0.35; çarpmaya yakın kısma', () => {
    expect(METEOR_FX.flash.ms).toBeLessThanOrEqual(80);
    expect(METEOR_FX.flash.alpha).toBeLessThanOrEqual(0.35);
    expect(impactSoon(27, 0, 30, 3)).toBe(true);
    expect(impactSoon(26, 0, 30, 3)).toBe(false);
  });
});
