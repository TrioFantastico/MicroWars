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

export interface PlayerStore {
  /** Cihazın oyuncusunu döner, yoksa oluşturur. Var olan oyuncunun adı değişmez. */
  findOrCreateGuest(input: NewPlayerInput): Promise<PlayerProfile>;
  getProfile(playerId: string): Promise<PlayerProfile | null>;
  getVillage(playerId: string): Promise<VillageLayout | null>;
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
  };
}
