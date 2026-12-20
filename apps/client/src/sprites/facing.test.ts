import { describe, expect, it } from 'vitest';
import {
  createFacing,
  drawnFacing,
  facingFromDelta,
  INITIAL_FACING,
  trackFacing,
  type Facing,
} from './facing';

describe('facingFromDelta', () => {
  it('8 yön ekrana göre (y aşağı)', () => {
    const cases: [number, number, Facing][] = [
      [1, 0, 'D'],
      [1, 1, 'GD'],
      [0, 1, 'G'],
      [-1, 1, 'GB'],
      [-1, 0, 'B'],
      [-1, -1, 'KB'],
      [0, -1, 'K'],
      [1, -1, 'KD'],
    ];
    for (const [dx, dy, f] of cases) expect(facingFromDelta(dx, dy)).toBe(f);
  });

  it('dilim sınırında önceki yön korunur', () => {
    // 25° aşağı: normalde GD dilimine (22.5°+) düşer, önceki D ise D kalır.
    const a = (25 * Math.PI) / 180;
    expect(facingFromDelta(Math.cos(a), Math.sin(a))).toBe('GD');
    expect(facingFromDelta(Math.cos(a), Math.sin(a), 'D')).toBe('D');
    // Açıkça farklı yönde önceki yön bırakılır.
    expect(facingFromDelta(0, 1, 'D')).toBe('G');
  });
});

describe('drawnFacing', () => {
  it('çizili 5 yön aynen, GB/B/KB aynalı', () => {
    expect(drawnFacing('G')).toEqual({ dir: 'G', flipX: false });
    expect(drawnFacing('KD')).toEqual({ dir: 'KD', flipX: false });
    expect(drawnFacing('GB')).toEqual({ dir: 'GD', flipX: true });
    expect(drawnFacing('B')).toEqual({ dir: 'D', flipX: true });
    expect(drawnFacing('KB')).toEqual({ dir: 'KD', flipX: true });
  });
});

describe('trackFacing', () => {
  it('başlangıçta kendi KD, rakip GB', () => {
    expect(createFacing(INITIAL_FACING.own).facing).toBe('KD');
    expect(createFacing(INITIAL_FACING.enemy).facing).toBe('GB');
  });

  it('yürürken hareket yönüne döner', () => {
    let s = createFacing('KD');
    s = trackFacing(s, { x: 0, y: 0 }, true);
    s = trackFacing(s, { x: -5, y: 0 }, true);
    expect(s.facing).toBe('B');
  });

  it('küçük hareketler birikir; eşik altı titreme yön değiştirmez', () => {
    let s = trackFacing(createFacing('KD'), { x: 0, y: 0 }, true);
    s = trackFacing(s, { x: 0.5, y: 0.5 }, true, 2);
    s = trackFacing(s, { x: -0.5, y: 0.3 }, true, 2);
    expect(s.facing).toBe('KD');
    s = trackFacing(s, { x: 0, y: 3 }, true, 2);
    expect(s.facing).toBe('G');
  });

  it('durunca ve saldırırken son yön kalır', () => {
    let s = trackFacing(createFacing('KD'), { x: 0, y: 0 }, true);
    s = trackFacing(s, { x: 10, y: 0 }, true);
    expect(s.facing).toBe('D');
    s = trackFacing(s, { x: 0, y: 30 }, false);
    expect(s.facing).toBe('D');
    // Yürüme yeniden başlayınca çapa durduğu yerden ölçülür.
    s = trackFacing(s, { x: 0, y: 30.5 }, true);
    expect(s.facing).toBe('D');
  });
});
