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
  sessionSecret: process.env.SESSION_SECRET ?? '',
};
