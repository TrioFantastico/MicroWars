import type { Placement } from '@microwars/shared';

/**
 * Maça dönüş bilgisi (sessionStorage): yeniden bağlanma token'ı ve oda kimliğine bağlı maç
 * hafızası (son gönderilen yerleşim, kullanılmış meteor hakkı). Saf; depolama dışarıdan verilir.
 */
const TOKEN_KEY = 'microwars.reconnect';
const MEMORY_KEY = 'microwars.match';

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface ResumeKeys {
  token: string;
  memory: string;
}

/** Oda kimliğine bağlı maç hafızası; başka odanınki yok sayılır. */
export interface MatchMemory {
  roomId: string;
  placements: Placement[];
  abilityUsed: number;
  /** Hızlı maç odası: beklerken oda kodu gösterilmez. */
  quick?: boolean;
}

/** Geliştirme modunda `?device=<ad>` ayrı anahtar kullanır (iki sekmede iki oyuncu). */
export function resumeKeys(search: string, dev: boolean): ResumeKeys {
  const suffix = dev ? new URLSearchParams(search).get('device') : null;
  const withSuffix = (key: string) => (suffix ? `${key}.${suffix}` : key);
  return { token: withSuffix(TOKEN_KEY), memory: withSuffix(MEMORY_KEY) };
}

function read(storage: KeyValueStore | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(storage: KeyValueStore | null, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // Gizli mod vb.: dönüş yalnızca bu bağlantıda (SDK'nın kendi yeniden bağlanması) çalışır.
  }
}

function remove(storage: KeyValueStore | null, key: string): void {
  try {
    storage?.removeItem(key);
  } catch {
    // Silinemiyorsa okunamaz da; önemsiz.
  }
}

export function loadToken(storage: KeyValueStore | null, keys: ResumeKeys): string | null {
  const token = read(storage, keys.token);
  return token ? token : null;
}

export function saveToken(storage: KeyValueStore | null, keys: ResumeKeys, token: string): void {
  if (token) write(storage, keys.token, token);
}

/** Bilerek çıkınca ve maç bitince: token ve maç hafızası silinir. */
export function clearResume(storage: KeyValueStore | null, keys: ResumeKeys): void {
  remove(storage, keys.token);
  remove(storage, keys.memory);
}

function emptyMemory(roomId: string): MatchMemory {
  return { roomId, placements: [], abilityUsed: 0 };
}

function isPlacement(value: unknown): value is Placement {
  if (typeof value !== 'object' || value === null) return false;
  const p = value as Record<string, unknown>;
  return ['slot', 'x', 'y', 'count'].every(
    (k) => typeof p[k] === 'number' && Number.isFinite(p[k]),
  );
}

/** Bu odanın hafızası; yok, bozuk veya başka odanınsa boş. */
export function loadMemory(
  storage: KeyValueStore | null,
  keys: ResumeKeys,
  roomId: string,
): MatchMemory {
  const raw = read(storage, keys.memory);
  if (!raw) return emptyMemory(roomId);
  try {
    const parsed = JSON.parse(raw) as Partial<MatchMemory> | null;
    if (parsed?.roomId !== roomId) return emptyMemory(roomId);
    const placements = Array.isArray(parsed.placements)
      ? parsed.placements
          .filter(isPlacement)
          .map(({ slot, x, y, count }) => ({ slot, x, y, count }))
      : [];
    const used = parsed.abilityUsed;
    const abilityUsed = typeof used === 'number' && Number.isInteger(used) && used > 0 ? used : 0;
    return { roomId, placements, abilityUsed, ...(parsed.quick === true && { quick: true }) };
  } catch {
    return emptyMemory(roomId);
  }
}

export function saveMemory(
  storage: KeyValueStore | null,
  keys: ResumeKeys,
  memory: MatchMemory,
): void {
  write(storage, keys.memory, JSON.stringify(memory));
}
