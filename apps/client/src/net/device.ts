/** localStorage anahtarı; geliştirmede `?device=2` ayrı kimlik için son ek alır. */
const STORAGE_KEY = 'microwars.deviceId';
const ID_BYTES = 16;
const HEX = 16;

type RandomSource = Pick<Crypto, 'getRandomValues'> & { randomUUID?: () => string };
type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Rastgele cihaz kimliği. `randomUUID` yalnızca güvenli bağlamda (https, localhost) var;
 * http adresinde getRandomValues ile 128 bit onaltılık kimlik üretilir.
 */
export function createDeviceId(random: RandomSource): string {
  if (typeof random.randomUUID === 'function') return random.randomUUID();
  const bytes = random.getRandomValues(new Uint8Array(ID_BYTES));
  return Array.from(bytes, (b) => b.toString(HEX).padStart(2, '0')).join('');
}

/** Geliştirme modunda `?device=<ad>` ayrı bir kimlik kullanır (iki sekmede iki oyuncu). */
export function deviceStorageKey(search: string, dev: boolean): string {
  const suffix = dev ? new URLSearchParams(search).get('device') : null;
  return suffix ? `${STORAGE_KEY}.${suffix}` : STORAGE_KEY;
}

/** Kayıtlı kimliği döner; yoksa bir kez üretip saklar. Depolama yoksa yalnızca bu oturumda geçerli. */
export function loadDeviceId(
  storage: KeyValueStore | null,
  key: string,
  create: () => string,
): string {
  try {
    const saved = storage?.getItem(key);
    if (saved) return saved;
  } catch {
    // Gizli mod vb.: depolama okunamıyor.
  }
  const id = create();
  try {
    storage?.setItem(key, id);
  } catch {
    // Saklanamazsa kimlik bu oturumla sınırlı kalır.
  }
  return id;
}

let cached: string | undefined;

/** Tarayıcıdaki kalıcı cihaz kimliği. */
export function getDeviceId(): string {
  cached ??= loadDeviceId(
    typeof localStorage === 'undefined' ? null : localStorage,
    deviceStorageKey(location.search, import.meta.env.DEV),
    () => createDeviceId(crypto),
  );
  return cached;
}
