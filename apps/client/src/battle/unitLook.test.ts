import { describe, expect, it } from 'vitest';
import {
  animStartFrame,
  brightnessTint,
  DEPTH_DARKEN,
  depthShade,
  idBrightness,
  MAX_BRIGHTNESS_VARIATION,
  outlineRgba,
  scaleColor,
  spriteScaleFromQuery,
} from './unitLook';

describe('idBrightness', () => {
  it('sabit ve ±%12 içinde, birimler arasında farklı', () => {
    const values = Array.from({ length: 84 }, (_, i) => idBrightness(i + 1));
    for (const v of values) {
      expect(Math.abs(v - 1)).toBeLessThanOrEqual(MAX_BRIGHTNESS_VARIATION + 1e-9);
    }
    expect(idBrightness(7)).toBe(idBrightness(7));
    expect(new Set(values.map((v) => v.toFixed(3))).size).toBeGreaterThan(60);
  });
});

describe('animStartFrame', () => {
  it('kare aralığında ve dağılmış', () => {
    const frames = Array.from({ length: 84 }, (_, i) => animStartFrame(i + 1, 6));
    for (const f of frames) {
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(6);
    }
    expect(new Set(frames).size).toBe(6);
    expect(animStartFrame(5, 1)).toBe(0);
  });
});

describe('depthShade', () => {
  it('arka biraz koyu, ön değişmez, aralık dışı kırpılır', () => {
    expect(depthShade(576, 64, 576)).toBe(1);
    expect(depthShade(64, 64, 576)).toBeCloseTo(1 - DEPTH_DARKEN);
    expect(depthShade(0, 64, 576)).toBeCloseTo(1 - DEPTH_DARKEN);
    expect(depthShade(320, 64, 576)).toBeCloseTo(1 - DEPTH_DARKEN / 2);
  });
});

describe('brightnessTint', () => {
  it('koyulaştırmada çarpma, açmada screen', () => {
    expect(brightnessTint(1)).toEqual({ mode: 'multiply', tint: 0xffffff });
    expect(brightnessTint(0.5).mode).toBe('multiply');
    const up = brightnessTint(1.1);
    expect(up.mode).toBe('screen');
    expect(up.tint & 0xff).toBe(Math.round(0.1 * 255));
  });
});

describe('scaleColor', () => {
  it('kanalları ölçekler', () => {
    expect(scaleColor(0xff8000, 0.5)).toBe(0x804000);
    expect(scaleColor(0x123456, 1)).toBe(0x123456);
  });
});

describe('outlineRgba', () => {
  const black = { r: 0, g: 0, b: 0, a: 255 };
  /** w×h tuval, verilen noktalar opak beyaz. */
  function canvas(w: number, h: number, points: [number, number][]): Uint8ClampedArray {
    const d = new Uint8ClampedArray(w * h * 4);
    for (const [x, y] of points) d.set([255, 255, 255, 255], (y * w + x) * 4);
    return d;
  }
  const alpha = (d: Uint8ClampedArray, w: number, x: number, y: number): number =>
    d[(y * w + x) * 4 + 3]!;

  it('opak pikselin 8 komşusunu konturlar, uzaktakine dokunmaz', () => {
    const src = canvas(5, 5, [[2, 2]]);
    const out = outlineRgba(src, 5, [{ x: 0, y: 0, w: 5, h: 5 }], black);
    expect(alpha(out, 5, 1, 1)).toBe(255);
    expect(alpha(out, 5, 3, 2)).toBe(255);
    expect(out[(2 * 5 + 2) * 4]).toBe(255); // gövde beyaz kalır
    expect(alpha(out, 5, 0, 0)).toBe(0);
    expect(alpha(src, 5, 1, 1)).toBe(0); // girdi değişmez
  });

  it('yan kareye taşmaz', () => {
    const src = canvas(4, 2, [[1, 0]]);
    const rects = [
      { x: 0, y: 0, w: 2, h: 2 },
      { x: 2, y: 0, w: 2, h: 2 },
    ];
    const out = outlineRgba(src, 4, rects, black);
    expect(alpha(out, 4, 0, 0)).toBe(255);
    expect(alpha(out, 4, 2, 0)).toBe(0);
  });
});

describe('spriteScaleFromQuery', () => {
  it('geliştirmede olcek okunur, üretimde ve geçersizde varsayılan', () => {
    expect(spriteScaleFromQuery('?olcek=0.7', true, 0.8)).toBe(0.7);
    expect(spriteScaleFromQuery('?olcek=0,6', true, 0.8)).toBe(0.6);
    expect(spriteScaleFromQuery('?olcek=0.7', false, 0.8)).toBe(0.8);
    expect(spriteScaleFromQuery('?olcek=abc', true, 0.8)).toBe(0.8);
    expect(spriteScaleFromQuery('?olcek=9', true, 0.8)).toBe(0.8);
    expect(spriteScaleFromQuery('', true, 0.8)).toBe(0.8);
  });
});
