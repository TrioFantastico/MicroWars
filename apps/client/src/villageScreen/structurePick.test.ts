import { describe, expect, it } from 'vitest';
import type { Vec2 } from '@microwars/shared';
import {
  boundsOf,
  expandToMin,
  framePixelAt,
  pickBadge,
  pickStructure,
  rectContains,
  spriteHit,
} from './structurePick';

const rect = { left: 0, top: 0, right: 10, bottom: 20 };
const never = () => false;
const always = () => true;
const inRect = (p: Vec2) => rectContains(rect, p);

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

  it('öndeki kulenin gövdesi arkadakinin tabanını örtünce kule seçilir', () => {
    const tower = { id: 'tower', inFootprint: false, visualHit: always, depth: 9 };
    const lumber = { id: 'lumber', inFootprint: true, visualHit: never, depth: 1 };
    expect(pickStructure([lumber, tower], { x: 5, y: 5 })).toBe(tower);
    expect(pickStructure([tower, lumber], { x: 5, y: 5 })).toBe(tower);
  });

  it('dolu pikseli olan yoksa taban karesi tutar (öndeki)', () => {
    const back = { id: 'back', inFootprint: true, visualHit: never, depth: 1 };
    const front = { id: 'front', inFootprint: true, visualHit: never, depth: 4 };
    const other = { id: 'other', inFootprint: false, visualHit: never, depth: 9 };
    expect(pickStructure([back, front, other], { x: 5, y: 5 })).toBe(front);
  });

  it('arkadaki yapının pikseli, öndekinin saydam kısmı üstündeyken seçilir', () => {
    const back = { id: 'back', inFootprint: false, visualHit: always, depth: 1 };
    const front = { id: 'front', inFootprint: true, visualHit: never, depth: 9 };
    expect(pickStructure([front, back], { x: 5, y: 5 })).toBe(back);
  });

  it('birden çok tabanda öndeki', () => {
    const back = { id: 'back', inFootprint: true, visualHit: never, depth: 2 };
    const front = { id: 'front', inFootprint: true, visualHit: never, depth: 5 };
    expect(pickStructure([front, back], { x: 0, y: 0 })).toBe(front);
  });

  it('tabanda değilse görselin dolu kısmı tutar, birden çoksa öndeki', () => {
    const back = { id: 'back', inFootprint: false, visualHit: inRect, depth: 2 };
    const front = { id: 'front', inFootprint: false, visualHit: inRect, depth: 7 };
    const empty = { id: 'empty', inFootprint: false, visualHit: never, depth: 99 };
    expect(pickStructure([back, front, empty], { x: 5, y: 5 })).toBe(front);
    expect(pickStructure([back, front, empty], { x: 50, y: 5 })).toBeUndefined();
  });

  it('eşit derinlikte listedeki ilki', () => {
    const a = { id: 'a', inFootprint: true, visualHit: never, depth: 3 };
    const b = { id: 'b', inFootprint: true, visualHit: never, depth: 3 };
    expect(pickStructure([a, b], { x: 0, y: 0 })?.id).toBe('a');
  });
});

describe('sprite pikseli', () => {
  // 4x4 kare, ekranda 2 kat ölçekli (8x8).
  const area = { bounds: { left: 100, top: 50, right: 108, bottom: 58 }, frameSize: 4 };
  // Yalnız sağ alt piksel (3,3) dolu.
  const alpha = (x: number, y: number) => (x === 3 && y === 3 ? 255 : 0);

  it('ekran noktası kare pikseline', () => {
    expect(framePixelAt(area, { x: 100, y: 50 })).toEqual({ x: 0, y: 0 });
    expect(framePixelAt(area, { x: 103.9, y: 52 })).toEqual({ x: 1, y: 1 });
    expect(framePixelAt(area, { x: 108, y: 58 })).toEqual({ x: 3, y: 3 });
    expect(framePixelAt(area, { x: 99, y: 50 })).toBeNull();
  });

  it('saydam piksel tutmaz, dolu piksel tutar', () => {
    expect(spriteHit(area, { x: 101, y: 51 }, alpha)).toBe(false);
    expect(spriteHit(area, { x: 107, y: 57 }, alpha)).toBe(true);
    expect(spriteHit(area, { x: 120, y: 57 }, alpha)).toBe(false);
  });

  it('okunamayan piksel tutmaz', () => {
    expect(spriteHit(area, { x: 107, y: 57 }, () => null)).toBe(false);
  });
});

describe('seviye rozeti', () => {
  const badgeRect = { left: 40, top: 40, right: 60, bottom: 50 };

  it('rozete basınca, örten yapıdan bağımsız, o savunma seçilir', () => {
    const townHall = { id: 'hall', inFootprint: true, visualHit: always, depth: 9 };
    const badge = { id: 'tower', bounds: badgeRect, depth: 1 };
    const p = { x: 50, y: 45 };
    // Belediye noktayı tamamen örtse de rozet önce bakılır.
    expect(pickStructure([townHall], p)).toBe(townHall);
    expect(pickBadge([badge], p)?.id).toBe('tower');
  });

  it('rozet dışında rozet seçilmez', () => {
    expect(pickBadge([{ id: 't', bounds: badgeRect, depth: 1 }], { x: 61, y: 45 })).toBeUndefined();
  });

  it('üst üste binen rozetlerden öndeki yapınınki', () => {
    const back = { id: 'back', bounds: badgeRect, depth: 2 };
    const front = { id: 'front', bounds: badgeRect, depth: 8 };
    expect(pickBadge([front, back], { x: 50, y: 45 })?.id).toBe('front');
  });
});

describe('rozet dokunma alanı', () => {
  const small = { left: 40, top: 40, right: 60, bottom: 50 };

  it('küçük rozet merkezi sabit en az minSize kareye büyür', () => {
    expect(expandToMin(small, 44)).toEqual({ left: 28, top: 23, right: 72, bottom: 67 });
  });

  it('zaten büyük kenar küçülmez', () => {
    expect(expandToMin(small, 10)).toEqual(small);
  });

  it('büyütülen alanın kenarına basınca rozet seçilir', () => {
    const badge = { id: 'tower', bounds: expandToMin(small, 44), depth: 1 };
    expect(pickBadge([badge], { x: 50, y: 66 })?.id).toBe('tower');
    expect(pickBadge([badge], { x: 50, y: 68 })).toBeUndefined();
  });
});
