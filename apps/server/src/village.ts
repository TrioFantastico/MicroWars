import {
  createDefaultVillage,
  upgradeCost,
  type Balance,
  type Level,
  type VillageLayout,
  type VillageStructure,
} from '@microwars/shared';
import { validateVillage, type ValidationResult } from '@microwars/sim';

/** Köyü veritabanındaki iki alana ayırır: sabit binalar ve taşınabilir savunmalar. */
export function splitVillage(structures: readonly VillageStructure[], balance: Balance) {
  return {
    buildings: structures.filter((s) => s.type in balance.buildings).map((s) => ({ ...s })),
    defenses: structures.filter((s) => s.type in balance.defenses).map((s) => ({ ...s })),
  };
}

const levelsById = (defenses: readonly Partial<VillageStructure>[]): Record<string, Level> =>
  Object.fromEntries(defenses.map((d) => [d?.id, d?.level ?? 1]));

/** Kayıttaki köy; güncel kurallara (balance) uymuyorsa hata. */
export function readStoredVillage(
  { buildings, defenses }: { buildings: unknown; defenses: unknown },
  balance: Balance,
): ValidationResult<VillageLayout> {
  if (!Array.isArray(buildings) || !Array.isArray(defenses)) {
    return { ok: false, error: 'kayıt bozuk' };
  }
  return validateVillage(
    { structures: [...(buildings as unknown[]), ...(defenses as unknown[])] },
    { ownedLevels: levelsById(defenses as Partial<VillageStructure>[]) },
    balance,
  );
}

/**
 * Geçersiz kayıt yerine geçen köy: konumlar varsayılan köyden, savunma seviyeleri yapı id'sine göre
 * kayıttan. Kayıtta okunabilir seviye yoksa 1; üst sınır `upgrades.maxLevel`.
 */
export function resetVillage(storedDefenses: unknown, balance: Balance): VillageLayout {
  const levels = levelsById(
    Array.isArray(storedDefenses) ? (storedDefenses as Partial<VillageStructure>[]) : [],
  );
  const village = createDefaultVillage(balance);
  return {
    ...village,
    structures: village.structures.map((s) => {
      const level = Object.hasOwn(levels, s.id) ? levels[s.id] : undefined;
      if (!(s.type in balance.defenses) || !Number.isInteger(level) || level! < 1) return s;
      return { ...s, level: Math.min(level!, balance.upgrades.maxLevel) };
    }),
  };
}

/** Tanımı duran ama köye konamayan (`maxDefenses` 0) ilk savunma türü. */
function findRemovedType(defenses: readonly unknown[], balance: Balance): string | undefined {
  return defenses
    .map((d) => (d as Partial<VillageStructure> | null)?.type)
    .find(
      (type) =>
        typeof type === 'string' &&
        Object.hasOwn(balance.defenses, type) &&
        balance.village.maxDefenses[type] === 0,
    );
}

/**
 * İstemcinin yeni savunma yerleşimi: yalnızca konum değişir. Sahip olunan her savunma, kayıttaki
 * türüyle listede olmalı; seviye her zaman kayıttan yazılır (eksik ya da düşük seviye yollamak
 * yükseltmeyi silmez).
 */
export function moveDefenses(
  current: VillageLayout,
  defenses: unknown,
  balance: Balance,
): ValidationResult<VillageLayout> {
  if (!Array.isArray(defenses)) return { ok: false, error: 'savunma listesi bekleniyor' };
  const removed = findRemovedType(defenses, balance);
  if (removed) return { ok: false, error: `${removed} oyundan kaldırıldı, köye konamaz` };
  const owned = splitVillage(current.structures, balance);
  const ownedLevels = levelsById(owned.defenses);
  const result = validateVillage(
    { structures: [...owned.buildings, ...(defenses as unknown[])] },
    { ownedLevels },
    balance,
  );
  if (!result.ok) return result;

  const { structures } = result.value;
  for (const { id, type } of owned.defenses) {
    const moved = structures.find((s) => s.id === id);
    if (!moved) return { ok: false, error: `savunma eksik: ${id}` };
    if (moved.type !== type) return { ok: false, error: `savunma türü değişemez: ${id}` };
  }
  return {
    ok: true,
    value: {
      ...result.value,
      structures: structures.map((s) =>
        Object.hasOwn(ownedLevels, s.id) ? { ...s, level: ownedLevels[s.id] } : s,
      ),
    },
  };
}

export type DefenseUpgrade =
  | { ok: true; village: VillageLayout; cost: ReturnType<typeof upgradeCost> }
  | { ok: false; error: 'unknownDefense' | 'maxLevel' };

/** Savunmayı bir seviye yükseltilmiş köy ve bedeli. Bakiyeyi denetlemez; sabit binalar yükselmez. */
export function upgradeDefense(
  current: VillageLayout,
  structureId: string,
  balance: Balance,
): DefenseUpgrade {
  const target = splitVillage(current.structures, balance).defenses.find(
    (d) => d.id === structureId,
  );
  if (!target) return { ok: false, error: 'unknownDefense' };
  const level = (target.level ?? 1) + 1;
  if (level > balance.upgrades.maxLevel) return { ok: false, error: 'maxLevel' };
  return {
    ok: true,
    cost: upgradeCost('defense', level, balance),
    village: {
      ...current,
      structures: current.structures.map((s) => (s.id === structureId ? { ...s, level } : s)),
    },
  };
}
