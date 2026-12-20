import { describe, expect, it } from 'vitest';
import { boundsOf, pickStructure, rectContains } from './structurePick';

const rect = { left: 0, top: 0, right: 10, bottom: 20 };

describe('yapı tutma alanı', () => {
  it('dikdörtgen sınırları dahil', () => {
    expect(rectContains(rect, { x: 0, y: 20 })).toBe(true);
    expect(rectContains(rect, { x: 10.1, y: 5 })).toBe(false);
  });

  it('noktaların sınır kutusu', () => {
    expect(
      boundsOf([
        { x: 3, y: -2 },
        { x: -1, y: 4 },
      ]),
    ).toEqual({ left: -1, top: -2, right: 3, bottom: 4 });
    expect(boundsOf([])).toBeNull();
  });

  it('görselin üst kısmı da tutar (taban dışı)', () => {
    const tower = { id: 'a', inFootprint: false, bounds: rect, depth: 1 };
    expect(pickStructure([tower], { x: 5, y: 2 })).toBe(tower);
    expect(pickStructure([tower], { x: 50, y: 2 })).toBeUndefined();
  });

  it('taban karesi sınırsız da tutar', () => {
    const a = { id: 'a', inFootprint: true, bounds: null, depth: 1 };
    expect(pickStructure([a], { x: 99, y: 99 })).toBe(a);
  });

  it('üst üste binende öndeki (derinliği yüksek) seçilir', () => {
    const back = { id: 'back', inFootprint: true, bounds: rect, depth: 5 };
    const front = { id: 'front', inFootprint: false, bounds: rect, depth: 9 };
    expect(pickStructure([back, front], { x: 5, y: 5 })).toBe(front);
    expect(pickStructure([front, back], { x: 5, y: 5 })).toBe(front);
  });

  it('eşit derinlikte listedeki ilki', () => {
    const a = { id: 'a', inFootprint: true, bounds: null, depth: 3 };
    const b = { id: 'b', inFootprint: true, bounds: null, depth: 3 };
    expect(pickStructure([a, b], { x: 0, y: 0 })?.id).toBe('a');
  });
});
