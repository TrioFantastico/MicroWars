import { parseOrigins, parsePositiveInt } from './env.js';

// Kökteki .env varsa yüklenir (src/ ve dist/ aynı derinlikte olduğu için yol ikisinde de geçerli).
try {
  process.loadEnvFile(new URL('../../../.env', import.meta.url));
} catch {
  // .env yoksa ortam değişkenleri kullanılır.
}

export const config = {
  port: Number(process.env.PORT ?? 2567),
  databaseUrl: process.env.DATABASE_URL ?? '',
  isProduction: process.env.NODE_ENV === 'production',
  /** Açıksa kadroda yalnızca oyuncunun kilidini açtığı şampiyonlar kabul edilir. */
  enforceChampionLocks: process.env.ENFORCE_CHAMPION_LOCKS === 'true',
  /** Yayında kabul edilen istemci adresleri; geliştirmede yok sayılır. */
  clientOrigins: parseOrigins(process.env.CLIENT_ORIGIN),
  /** IP başına dakikada açılabilecek misafir hesabı; aynı Wi-Fi'daki herkes bu sınırı paylaşır. */
  guestCreatePerMinute: parsePositiveInt(process.env.RATE_LIMIT_GUEST_PER_MIN, 30),
  sessionSecret: process.env.SESSION_SECRET ?? '',
};
