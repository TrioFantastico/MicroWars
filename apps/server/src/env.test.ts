import { describe, expect, it } from 'vitest';
import { parseOrigins, parsePositiveInt, productionEnvErrors } from './env.js';

const valid = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://u:p@db:5432/app',
  SESSION_SECRET: 'uzun-rastgele-deger',
  CLIENT_ORIGIN: 'https://oyun.example.com',
};

describe('parseOrigins', () => {
  it('virgülle ayırır, boşluğu, boş parçayı ve sondaki / işaretini atar', () => {
    expect(parseOrigins(' https://a.com/ , http://localhost:5173,, ')).toEqual([
      'https://a.com',
      'http://localhost:5173',
    ]);
    expect(parseOrigins(undefined)).toEqual([]);
  });
});

describe('productionEnvErrors', () => {
  it('geliştirmede hiçbir değişkeni zorunlu tutmaz', () => {
    expect(productionEnvErrors({})).toEqual([]);
    expect(productionEnvErrors({ NODE_ENV: 'development' })).toEqual([]);
  });

  it('eksiksiz yayın ortamını kabul eder', () => {
    expect(productionEnvErrors(valid)).toEqual([]);
    const CLIENT_ORIGIN = 'https://a.com/, https://localhost';
    expect(productionEnvErrors({ ...valid, CLIENT_ORIGIN })).toEqual([]);
  });

  it('eksik değişkenlerin hepsini birden bildirir', () => {
    const errors = productionEnvErrors({ NODE_ENV: 'production', DATABASE_URL: ' ' });
    expect(errors).toHaveLength(3);
    expect(errors.join()).toMatch(/DATABASE_URL.*SESSION_SECRET.*CLIENT_ORIGIN/);
  });

  it('örnek SESSION_SECRET değerini reddeder', () => {
    expect(productionEnvErrors({ ...valid, SESSION_SECRET: 'dev-only-change-me' })).toEqual([
      expect.stringContaining('SESSION_SECRET'),
    ]);
  });

  it.each(['*', 'oyun.example.com', 'https://oyun.example.com/yol', 'wss://oyun.example.com'])(
    'geçersiz CLIENT_ORIGIN: %s',
    (origin) => {
      const CLIENT_ORIGIN = `https://a.com,${origin}`;
      expect(productionEnvErrors({ ...valid, CLIENT_ORIGIN })).toEqual([
        expect.stringContaining(`"${origin}"`),
      ]);
    },
  );
});

describe('parsePositiveInt', () => {
  it.each([
    ['50', 50],
    [' 5 ', 5],
    [undefined, 30],
    ['', 30],
    ['0', 30],
    ['-3', 30],
    ['1.5', 30],
    ['çok', 30],
  ])('%j → %i', (value, expected) => {
    expect(parsePositiveInt(value, 30)).toBe(expected);
  });
});
