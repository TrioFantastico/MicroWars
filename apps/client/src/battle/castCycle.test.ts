import { describe, expect, it } from 'vitest';
import { CastCycle } from './castCycle';

describe('CastCycle', () => {
  const make = () => new CastCycle(2200, 300, 600);

  it('atış olmadan saldırı animasyonu oynamaz', () => {
    expect(make().update(true, 5000)).toBeNull();
  });

  it('atışta atış karesinden sürer, bitince bekler, sonraki atıştan önce hazırlanır', () => {
    const c = make();
    c.release(1000);
    expect(c.update(true, 1000)).toBe(700);
    expect(c.update(true, 1299)).toBe(700);
    expect(c.update(true, 1300)).toBeNull();
    expect(c.update(true, 2899)).toBeNull();
    expect(c.update(true, 2900)).toBe(2900);
    c.release(3200);
    expect(c.update(true, 3200)).toBe(2900);
  });

  it('hazırlıkta yürümeye geçerse iptal; atış yapılmışsa tamamlanır', () => {
    const c = make();
    c.release(1000);
    expect(c.update(false, 1100)).toBe(700);
    c.update(true, 2900);
    expect(c.update(false, 2950)).toBeNull();
    expect(c.update(true, 6000)).toBeNull();
  });
});
