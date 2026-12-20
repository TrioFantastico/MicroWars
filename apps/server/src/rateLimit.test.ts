import { describe, expect, it } from 'vitest';
import { createRateLimiter, rateLimitKey } from './rateLimit.js';

describe('createRateLimiter', () => {
  it('sınırı anahtar başına sayar, pencere bitince sıfırlar', () => {
    let time = 1_000;
    const limiter = createRateLimiter(2, () => time);
    expect([limiter.hit('a'), limiter.hit('a')]).toEqual([0, 0]);
    expect(limiter.hit('a')).toBe(60);
    expect(limiter.hit('b')).toBe(0);
    time += 59_500;
    expect(limiter.hit('a')).toBe(1);
    time += 500;
    expect(limiter.hit('a')).toBe(0);
  });
});

describe('rateLimitKey', () => {
  it.each([
    ['1.2.3.4', '1.2.3.4'],
    ['::ffff:1.2.3.4', '1.2.3.4'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['2001:0DB8:1:2::9', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
    ['unknown', 'unknown'],
  ])('%s → %s', (ip, key) => {
    expect(rateLimitKey(ip)).toBe(key);
  });
});
