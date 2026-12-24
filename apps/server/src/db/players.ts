import type { Balance, VillageLayout } from '@microwars/shared';
import type { ValidationResult } from '@microwars/sim';
import { Prisma } from '../generated/prisma/client.js';
import {
  moveDefenses,
  readStoredVillage,
  resetVillage,
  splitVillage,
  upgradeDefense,
} from '../village.js';
import type { Db } from './client.js';
import { newPlayerData, type NewPlayerInput } from './newPlayer.js';

/** İstemciye dönen profil. deviceId giriş anahtarı olduğu için burada yer almaz. */
export interface PlayerProfile {
  id: string;
  name: string;
  gold: number;
  wood: number;
  champions: { championId: string; level: number }[];
}

export type UnlockFailure =
  'unknownChampion' | 'alreadyUnlocked' | 'insufficientGold' | 'playerNotFound';

export type UnlockResult =
  { ok: true; player: PlayerProfile } | { ok: false; error: UnlockFailure };

export type UpgradeFailure = 'unknownDefense' | 'maxLevel' | 'insufficientWood' | 'playerNotFound';

export type UpgradeResult =
  | { ok: true; player: PlayerProfile; village: VillageLayout }
  | { ok: false; error: UpgradeFailure };

export interface PlayerStore {
  /** Cihazın oyuncusu; yoksa null. */
  findGuest(deviceId: string): Promise<PlayerProfile | null>;
  /** Cihazın oyuncusunu döner, yoksa oluşturur. Var olan oyuncunun adı değişmez. */
  findOrCreateGuest(input: NewPlayerInput): Promise<PlayerProfile>;
  getProfile(playerId: string): Promise<PlayerProfile | null>;
  /**
   * Güncel kurallara uyan köy. Kayıt uymuyorsa (ör. balance değişti) konumlar varsayılana
   * sıfırlanıp kaydedilir, savunma seviyeleri korunur. Köy her yerde buradan okunur, baskındaki rakip köyü de.
   */
  getVillage(playerId: string): Promise<VillageLayout | null>;
  /** Savunmaları taşır. Geçersiz yerleşimde kayıt değişmez; oyuncu yoksa null. */
  saveDefenses(
    playerId: string,
    defenses: unknown,
  ): Promise<ValidationResult<VillageLayout> | null>;
  /** Savunmayı bir seviye yükseltir ve bedeli (balance upgrades.defense) düşer; ikisi tek transaction'da. */
  upgradeDefense(playerId: string, structureId: string): Promise<UpgradeResult>;
  /** Bedeli (balance unlockCost) düşer ve şampiyonu ekler; ikisi birden olur ya da hiçbiri olmaz. */
  unlockChampion(playerId: string, championId: string): Promise<UnlockResult>;
}

/** Transaction'ı geri aldırmak için fırlatılır. */
class UnlockRejected extends Error {
  constructor(readonly reason: UnlockFailure) {
    super(reason);
  }
}

const profileSelect = {
  id: true,
  name: true,
  gold: true,
  wood: true,
  champions: { select: { championId: true, level: true }, orderBy: { championId: 'asc' } },
} satisfies Prisma.PlayerSelect;

/**
 * Bedelsiz şampiyonlar kayıtta olmasa da açıktır: kayıt yalnız hesap açılırken yazılır, sonradan
 * balance'a eklenen bedelsiz şampiyon eski hesaplarda yoktur. Kayıttaki seviye korunur.
 */
export function withFreeChampions(
  owned: PlayerProfile['champions'],
  balance: Balance,
): PlayerProfile['champions'] {
  const ids = new Set(owned.map((c) => c.championId));
  const missing = Object.entries(balance.champions)
    .filter(([id, champion]) => champion.unlockCost === 0 && !ids.has(id))
    .map(([championId]) => ({ championId, level: 1 }));
  if (missing.length === 0) return owned;
  return [...owned, ...missing].sort((a, b) => (a.championId < b.championId ? -1 : 1));
}

export function createPlayerStore(db: Db, balance: Balance): PlayerStore {
  /** Veritabanından okunan her profil buradan geçer. */
  const toProfile = (row: PlayerProfile): PlayerProfile => ({
    ...row,
    champions: withFreeChampions(row.champions, balance),
  });
  const findProfile = async (where: Prisma.PlayerWhereUniqueInput) => {
    const row = await db.player.findUnique({ where, select: profileSelect });
    return row && toProfile(row);
  };

  const writeVillage = (tx: Prisma.TransactionClient, playerId: string, village: VillageLayout) =>
    tx.village.update({
      where: { playerId },
      data: splitVillage(village.structures, balance) as unknown as Prisma.VillageUpdateInput,
    });

  /** Satırı kilitleyip okur, geçersizse sıfırlar: eşzamanlı bir kayıt sıfırlamayla ezilmez. */
  const lockVillage = async (tx: Prisma.TransactionClient, playerId: string) => {
    await tx.$queryRaw`SELECT 1 FROM "Village" WHERE "playerId" = ${playerId} FOR UPDATE`;
    const stored = await tx.village.findUnique({ where: { playerId } });
    if (!stored) return null;
    const village = readStoredVillage(stored, balance);
    if (village.ok) return village.value;
    console.warn(`Köy sıfırlandı (oyuncu ${playerId}): ${village.error}`);
    const reset = resetVillage(stored.defenses, balance);
    await writeVillage(tx, playerId, reset);
    return reset;
  };

  return {
    findGuest: (deviceId) => findProfile({ deviceId }),

    async findOrCreateGuest(input) {
      const where = { deviceId: input.deviceId };
      const existing = await findProfile(where);
      if (existing) return existing;
      try {
        const created = await db.player.create({
          data: newPlayerData(input, balance),
          select: profileSelect,
        });
        return toProfile(created);
      } catch (error) {
        // Aynı cihazdan eşzamanlı iki ilk giriş: diğer istek oyuncuyu oluşturdu.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          return toProfile(await db.player.findUniqueOrThrow({ where, select: profileSelect }));
        }
        throw error;
      }
    },

    getProfile: (id) => findProfile({ id }),

    async getVillage(playerId) {
      const stored = await db.village.findUnique({ where: { playerId } });
      if (!stored) return null;
      const village = readStoredVillage(stored, balance);
      if (village.ok) return village.value;
      return db.$transaction((tx) => lockVillage(tx, playerId));
    },

    saveDefenses: (playerId, defenses) =>
      db.$transaction(async (tx) => {
        const current = await lockVillage(tx, playerId);
        if (!current) return null;
        const moved = moveDefenses(current, defenses, balance);
        if (moved.ok) await writeVillage(tx, playerId, moved.value);
        return moved;
      }),

    upgradeDefense: (playerId, structureId) =>
      db.$transaction(async (tx): Promise<UpgradeResult> => {
        // Köy kilidi eşzamanlı yükseltmeleri sıraya sokar: her istek bir öncekinin seviyesini görür.
        const current = await lockVillage(tx, playerId);
        if (!current) return { ok: false, error: 'playerNotFound' };
        const upgrade = upgradeDefense(current, structureId, balance);
        if (!upgrade.ok) return upgrade;
        const { resource, amount } = upgrade.cost;
        // Bakiye koşulu güncellemenin içinde: eşzamanlı bir harcama bakiyeyi eksiye düşüremez.
        const paid = await tx.player.updateMany({
          where: { id: playerId, [resource]: { gte: amount } },
          data: { [resource]: { decrement: amount } },
        });
        if (paid.count === 0) return { ok: false, error: 'insufficientWood' };
        await writeVillage(tx, playerId, upgrade.village);
        const player = await tx.player.findUniqueOrThrow({
          where: { id: playerId },
          select: profileSelect,
        });
        return { ok: true, player: toProfile(player), village: upgrade.village };
      }),

    async unlockChampion(playerId, championId) {
      const champion = Object.hasOwn(balance.champions, championId)
        ? balance.champions[championId]
        : undefined;
      if (!champion) return { ok: false, error: 'unknownChampion' };
      const { unlockCost } = champion;
      try {
        const player = await db.$transaction(async (tx) => {
          // Önce ekleme: eşzamanlı aynı istek birincil anahtarda bekler, altın iki kez düşmez.
          const added = await tx.ownedChampion.createMany({
            data: { playerId, championId, level: 1 },
            skipDuplicates: true,
          });
          if (added.count === 0) throw new UnlockRejected('alreadyUnlocked');
          // Bakiye koşulu güncellemenin içinde: farklı şampiyonlar aynı anda açılırsa altın eksiye düşmez.
          const paid = await tx.player.updateMany({
            where: { id: playerId, gold: { gte: unlockCost } },
            data: { gold: { decrement: unlockCost } },
          });
          if (paid.count === 0) throw new UnlockRejected('insufficientGold');
          return tx.player.findUniqueOrThrow({ where: { id: playerId }, select: profileSelect });
        });
        return { ok: true, player: toProfile(player) };
      } catch (error) {
        if (error instanceof UnlockRejected) return { ok: false, error: error.reason };
        // Yabancı anahtar: oyuncu silinmiş.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
          return { ok: false, error: 'playerNotFound' };
        }
        throw error;
      }
    },
  };
}
