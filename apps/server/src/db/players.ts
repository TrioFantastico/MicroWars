import type { Balance, VillageLayout, VillageStructure } from '@microwars/shared';
import { Prisma } from '../generated/prisma/client.js';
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

export interface PlayerStore {
  /** Cihazın oyuncusunu döner, yoksa oluşturur. Var olan oyuncunun adı değişmez. */
  findOrCreateGuest(input: NewPlayerInput): Promise<PlayerProfile>;
  getProfile(playerId: string): Promise<PlayerProfile | null>;
  getVillage(playerId: string): Promise<VillageLayout | null>;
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

export function createPlayerStore(db: Db, balance: Balance): PlayerStore {
  return {
    async findOrCreateGuest(input) {
      const where = { deviceId: input.deviceId };
      const existing = await db.player.findUnique({ where, select: profileSelect });
      if (existing) return existing;
      try {
        return await db.player.create({
          data: newPlayerData(input, balance),
          select: profileSelect,
        });
      } catch (error) {
        // Aynı cihazdan eşzamanlı iki ilk giriş: diğer istek oyuncuyu oluşturdu.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          return db.player.findUniqueOrThrow({ where, select: profileSelect });
        }
        throw error;
      }
    },

    getProfile: (id) => db.player.findUnique({ where: { id }, select: profileSelect }),

    async getVillage(playerId) {
      const village = await db.village.findUnique({ where: { playerId } });
      if (!village) return null;
      const buildings = village.buildings as unknown as VillageStructure[];
      const defenses = village.defenses as unknown as VillageStructure[];
      const { width, height } = balance.village;
      return { width, height, structures: [...buildings, ...defenses] };
    },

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
        return { ok: true, player };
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
