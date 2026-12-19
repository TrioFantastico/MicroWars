import type { Balance } from '../balance/schema.js';
import type { VillageLayout } from '../types/sim.js';

/** Yeni oyuncunun köyü: sabit binalar + seviye 1 varsayılan savunmalar (balance.village). */
export function createDefaultVillage(balance: Balance): VillageLayout {
  const { width, height, buildings, defaultDefenses } = balance.village;
  return {
    width,
    height,
    structures: [
      ...buildings.map((s) => ({ ...s })),
      ...defaultDefenses.map((s) => ({ ...s, level: 1 })),
    ],
  };
}
