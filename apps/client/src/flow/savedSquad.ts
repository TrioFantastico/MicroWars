import type { ChampionId } from '@microwars/shared';
import type { SquadRules } from './squad';

/** localStorage anahtarı; geliştirmede `?device=<ad>` ayrı kadro için son ek alır. */
const STORAGE_KEY = 'microwars.squad';

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

/** Geçerli kadro: tam slot sayısı, bilinen şampiyonlar, aynı şampiyon sınırı. */
export function isValidSquad(
  value: unknown,
  rules: SquadRules,
  championIds: readonly ChampionId[],
): value is ChampionId[] {
  if (!Array.isArray(value) || value.length !== rules.slotCount) return false;
  const counts = new Map<ChampionId, number>();
  for (const id of value) {
    if (typeof id !== 'string' || !championIds.includes(id)) return false;
    const count = (counts.get(id) ?? 0) + 1;
    if (count > rules.maxSameChampion) return false;
    counts.set(id, count);
  }
  return true;
}

/**
 * Kayıt yoksa: bedelsiz şampiyonlar (balance sırasıyla) slotlara döngüsel dağıtılır. Bedelsiz
 * şampiyon yoksa veya döngü aynı şampiyon sınırını aşarsa balance.json'daki ilk slotCount şampiyon.
 */
export function defaultSquad(
  rules: SquadRules,
  championIds: readonly ChampionId[],
  freeIds: readonly ChampionId[] = [],
): ChampionId[] {
  if (freeIds.length > 0) {
    const cycled = Array.from(
      { length: rules.slotCount },
      (_, slot) => freeIds[slot % freeIds.length]!,
    );
    if (isValidSquad(cycled, rules, championIds)) return cycled;
  }
  return championIds.slice(0, rules.slotCount);
}

/** Kayıtlı metni çözer; yoksa, bozuksa veya geçersizse varsayılan kadro. */
export function parseSquad(
  raw: string | null | undefined,
  rules: SquadRules,
  championIds: readonly ChampionId[],
  freeIds: readonly ChampionId[] = [],
): ChampionId[] {
  if (raw) {
    try {
      const value: unknown = JSON.parse(raw);
      if (isValidSquad(value, rules, championIds)) return value;
    } catch {
      // Bozuk kayıt: varsayılan.
    }
  }
  return defaultSquad(rules, championIds, freeIds);
}

export function squadStorageKey(search: string, dev: boolean): string {
  const suffix = dev ? new URLSearchParams(search).get('device') : null;
  return suffix ? `${STORAGE_KEY}.${suffix}` : STORAGE_KEY;
}

export function loadSquad(
  storage: KeyValueStore | null,
  key: string,
  rules: SquadRules,
  championIds: readonly ChampionId[],
  freeIds: readonly ChampionId[] = [],
): ChampionId[] {
  let raw: string | null = null;
  try {
    raw = storage?.getItem(key) ?? null;
  } catch {
    // Gizli mod vb.: depolama okunamıyor.
  }
  return parseSquad(raw, rules, championIds, freeIds);
}

/** Yalnızca geçerli kadro kaydedilir; kaydedildiyse true. */
export function saveSquad(
  storage: KeyValueStore | null,
  key: string,
  squad: readonly (ChampionId | null)[],
  rules: SquadRules,
  championIds: readonly ChampionId[],
): boolean {
  if (!isValidSquad(squad, rules, championIds)) return false;
  try {
    storage?.setItem(key, JSON.stringify(squad));
  } catch {
    // Depolama yazılamıyor: kadro yalnızca bu oturumda geçerli.
  }
  return true;
}
