import type { Balance, RaidResult, Resources, Team } from '@microwars/shared';

/** Ödülsüz oyuncu ve boş rapor alanları için. */
export const NO_RESOURCES: Resources = { gold: 0, wood: 0 };

/** Boş (null) kalemler atlanır. */
export function sumResources(...items: (Resources | null)[]): Resources {
  return items.reduce<Resources>(
    (sum, item) => ({ gold: sum.gold + (item?.gold ?? 0), wood: sum.wood + (item?.wood ?? 0) }),
    NO_RESOURCES,
  );
}

/** Takım sırasına göre meydan ödülü. Kendi isteğiyle çıkan (left) ödül almaz. */
export function battleRewards(
  winner: Team,
  left: readonly [boolean, boolean],
  { economy }: Balance,
): [Resources, Resources] {
  const reward = (team: Team): Resources => {
    if (left[team]) return NO_RESOURCES;
    return team === winner ? economy.battleWin : economy.battleLoss;
  };
  return [reward(0), reward(1)];
}

/** Baskının iki oyuncuya etkisi; tüm değerler tam sayı ve negatif olmayan. */
export interface RaidTransfers {
  /** Saldıranın ganimeti: fromDefender + fromSystem. */
  loot: Resources;
  /** Savunmacının gerçek kaybı (rapordaki defenderLoss). */
  fromDefender: Resources;
  fromSystem: Resources;
  /** Belediye düşmediyse null. Tamamı sistemden. */
  conquestBonus: Resources | null;
  /** Transferlerden sonraki bakiyeler. */
  after: { attacker: Resources; defender: Resources };
}

function mapResources(compute: (kind: keyof Resources) => number): Resources {
  return { gold: compute('gold'), wood: compute('wood') };
}

/**
 * Baskın ekonomisi. Savunmacı ganimetin `raidRealTransferRatio` kadarını öder, ama her kaynakta
 * kasasının en fazla `defenderMaxLossRatio` kadarını kaybeder; ganimetin kalanını sistem üretir,
 * yani sınır saldıranın kazancını azaltmaz. Bakiyeler tam sayı olduğu için kesirler aşağı yuvarlanır.
 */
export function raidTransfers(
  result: RaidResult,
  attacker: Resources,
  defender: Resources,
  { economy }: Balance,
): RaidTransfers {
  const loot = mapResources((kind) => Math.floor(result.loot[kind]));
  const fromDefender = mapResources((kind) =>
    Math.min(
      Math.floor(loot[kind] * economy.raidRealTransferRatio),
      Math.floor(defender[kind] * economy.defenderMaxLossRatio),
    ),
  );
  const conquestBonus = result.townHallDestroyed ? economy.conquestBonus : null;
  return {
    loot,
    fromDefender,
    fromSystem: mapResources((kind) => loot[kind] - fromDefender[kind]),
    conquestBonus,
    after: {
      attacker: mapResources((kind) => attacker[kind] + loot[kind] + (conquestBonus?.[kind] ?? 0)),
      defender: mapResources((kind) => defender[kind] - fromDefender[kind]),
    },
  };
}
