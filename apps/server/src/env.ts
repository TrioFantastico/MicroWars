/** .env.example'daki örnek değer: herkesçe bilinir, yayında token imzalamak için kullanılamaz. */
const EXAMPLE_SESSION_SECRET = 'dev-only-change-me';

type Env = Record<string, string | undefined>;

/** CLIENT_ORIGIN'deki virgülle ayrılmış adresler; sondaki "/" ve boş parçalar atılır. */
export function parseOrigins(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((part) => part.trim().replace(/\/$/, ''))
    .filter((part) => part !== '');
}

/** Pozitif tamsayı; yoksa veya geçersizse varsayılan. */
export function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value?.trim());
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/** Tarayıcının Origin başlığında yollayacağı biçim mi: şema + alan adı (+ port), yol yok. */
function isHttpOrigin(value: string): boolean {
  return /^https?:/.test(value) && URL.canParse(value) && new URL(value).origin === value;
}

/** Yayın ortamındaki eksik veya hatalı değişkenler; geliştirmede ve sorun yoksa boş. */
export function productionEnvErrors(env: Env): string[] {
  if (env.NODE_ENV !== 'production') return [];
  const errors: string[] = [];

  if (!env.DATABASE_URL?.trim()) {
    errors.push('DATABASE_URL tanımlı değil (Postgres bağlantı adresi)');
  }

  if (!env.SESSION_SECRET?.trim()) {
    errors.push('SESSION_SECRET tanımlı değil (üretmek için: openssl rand -hex 32)');
  } else if (env.SESSION_SECRET.trim() === EXAMPLE_SESSION_SECRET) {
    errors.push('SESSION_SECRET örnek değerde kalmış (üretmek için: openssl rand -hex 32)');
  }

  const origins = parseOrigins(env.CLIENT_ORIGIN);
  if (origins.length === 0) {
    errors.push('CLIENT_ORIGIN tanımlı değil (istemci adresi, ör. https://oyun.example.com)');
  }
  for (const origin of origins) {
    if (!isHttpOrigin(origin)) {
      errors.push(
        `CLIENT_ORIGIN geçersiz: "${origin}" (beklenen: https://alan-adi, küçük harf, yol yok)`,
      );
    }
  }
  return errors;
}
