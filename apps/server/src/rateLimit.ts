import { isIPv6 } from 'node:net';
import type { Request } from 'express';
import { config } from './config.js';

const WINDOW_MS = 60_000;

/** IP başına dakikalık istek sınırları (oyun değeri değil, kötüye kullanım önlemi). */
export const RATE_LIMITS = {
  /** Yalnızca yeni hesap açma; istemci her oda ve köy açılışında giriş yaptığı için giriş sayılmaz. */
  guestCreate: config.guestCreatePerMinute,
  villageUpgrade: 20,
  championUnlock: 20,
  villageSave: 30,
};
export type RateLimits = typeof RATE_LIMITS;

export interface RateLimiter {
  /** İsteği sayar. Sınır aşıldıysa beklenecek saniyeyi, aşılmadıysa 0 döner. */
  hit(key: string): number;
}

/**
 * Sabit pencereli sayaç. Bellekte tutulur: sunucu tek kopya çalışır (docs/deploy.md). Pencere
 * bitince bütün sayaçlar silinir, bellek bir dakikalık adres sayısıyla sınırlı kalır.
 */
export function createRateLimiter(limit: number, now: () => number = Date.now): RateLimiter {
  const counts = new Map<string, number>();
  let resetAt = 0;
  return {
    hit(key) {
      const time = now();
      if (time >= resetAt) {
        counts.clear();
        resetAt = time + WINDOW_MS;
      }
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return count > limit ? Math.ceil((resetAt - time) / 1000) : 0;
    },
  };
}

/** IPv6'da ilk 64 bit: tek abone bu bloğun içinde istediği kadar adres kullanabilir. */
export function rateLimitKey(ip: string): string {
  const address = ip.replace(/^::ffff:(?=\d+\.)/i, '');
  if (!isIPv6(address)) return address;
  const [head = '', tail] = address.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  const groups = [...left, ...Array<string>(zeros).fill('0'), ...right];
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

/**
 * İstemci adresi. Yayında soket adresi Railway'in vekilidir; gerçek adresi Railway `X-Real-IP`'ye
 * yazar. Express'in `trust proxy`'si X-Forwarded-For okur ve sabit atlama sayısı ister, Railway
 * ikisini de garanti etmez. Geliştirmede vekil yoktur, başlık uydurulabileceği için okunmaz.
 */
export function clientKey(req: Request): string {
  const realIp = config.isProduction ? req.get('x-real-ip')?.trim() : undefined;
  return rateLimitKey(realIp || req.socket.remoteAddress || 'unknown');
}
