import { describe, expect, it } from 'vitest';
import { Pool } from './pool';

describe('Pool', () => {
  it('sınıra kadar üretir, sonra null; bırakılan yeniden kullanılır', () => {
    let made = 0;
    const pool = new Pool(() => ({ n: made++ }), 2);
    const a = pool.acquire();
    const b = pool.acquire();
    expect(pool.acquire()).toBeNull();
    expect(pool.active).toBe(2);
    pool.release(a!);
    expect(pool.acquire()).toBe(a);
    expect(made).toBe(2);
    expect(b).not.toBe(a);
  });
});
