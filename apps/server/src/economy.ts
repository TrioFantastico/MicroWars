import type { Balance, Resources, Team } from '@microwars/shared';

/** Ödülsüz oyuncu ve boş rapor alanları için. */
export const NO_RESOURCES: Resources = { gold: 0, wood: 0 };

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
