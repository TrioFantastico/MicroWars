import { createDefaultVillage, type Balance, type VillageStructure } from '@microwars/shared';

export interface NewPlayerInput {
  deviceId: string;
  name: string;
}

/** Köyü veritabanındaki iki alana ayırır: sabit binalar ve taşınabilir savunmalar. */
export function splitVillage(structures: readonly VillageStructure[], balance: Balance) {
  return {
    buildings: structures.filter((s) => s.type in balance.buildings).map((s) => ({ ...s })),
    defenses: structures.filter((s) => s.type in balance.defenses).map((s) => ({ ...s })),
  };
}

/** Yeni oyuncunun Prisma create verisi: başlangıç altını, bedelsiz şampiyonlar seviye 1, varsayılan köy. */
export function newPlayerData({ deviceId, name }: NewPlayerInput, balance: Balance) {
  return {
    deviceId,
    name,
    gold: balance.economy.startingGold,
    champions: {
      create: Object.entries(balance.champions)
        .filter(([, champion]) => champion.unlockCost === 0)
        .map(([championId]) => ({ championId, level: 1 })),
    },
    village: { create: splitVillage(createDefaultVillage(balance).structures, balance) },
  };
}
