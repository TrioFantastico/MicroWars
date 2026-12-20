import { createDefaultVillage, type Balance } from '@microwars/shared';
import { splitVillage } from '../village.js';

export interface NewPlayerInput {
  deviceId: string;
  name: string;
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
