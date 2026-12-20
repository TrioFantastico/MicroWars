import type { Balance, Level, VillageLayout, VillageStructure } from '@microwars/shared';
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
