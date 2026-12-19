import { describe, expect, it } from 'vitest';
import { signToken, verifyToken } from './token.js';

const secret = 'test-secret';
const now = Date.UTC(2026, 0, 1);
const DAY_MS = 24 * 60 * 60 * 1000;

describe('token', () => {
  const token = signToken('p1', { secret, now });

  it('imzalanan token doğrulanır', () => {
    expect(verifyToken(token, { secret, now })).toEqual({
      playerId: 'p1',
      exp: (now + 30 * DAY_MS) / 1000,
    });
  });

  it('30 gün sonra geçersiz olur', () => {
    expect(verifyToken(token, { secret, now: now + 30 * DAY_MS - 1000 })).not.toBeNull();
    expect(verifyToken(token, { secret, now: now + 30 * DAY_MS })).toBeNull();
  });

  it('başka sırla imzalanan veya yükü değiştirilen token reddedilir', () => {
    expect(verifyToken(token, { secret: 'other', now })).toBeNull();
    const forged = Buffer.from(JSON.stringify({ playerId: 'p2', exp: 9e9 })).toString('base64url');
    expect(verifyToken(`${forged}.${token.split('.')[1]}`, { secret, now })).toBeNull();
  });

  it.each([undefined, null, 42, '', '.', 'abc', 'a.b', 'a.b.c', `${token}.x`])(
    'bozuk değer reddedilir: %s',
    (value) => {
      expect(verifyToken(value, { secret, now })).toBeNull();
    },
  );

  it('sır boşsa sessizce çalışmaz', () => {
    expect(() => signToken('p1', { secret: '' })).toThrow('SESSION_SECRET');
    expect(() => verifyToken(token, { secret: '' })).toThrow('SESSION_SECRET');
  });
});
