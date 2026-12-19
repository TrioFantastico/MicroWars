import type { BattleResult } from '@microwars/shared';
import type { Prisma } from '../generated/prisma/client.js';
import type { Db } from './client.js';

/** Match.seed Postgres Int'tir: tohum [0, MAX_SEED) aralığında üretilir. */
export const MAX_SEED = 2 ** 31;

export interface MatchRecord {
  seed: number;
  /** Takım sırasına göre oyuncu id'leri. */
  playerIds: readonly [string, string];
  result: BattleResult;
}

export interface MatchStore {
  saveMatch(record: MatchRecord): Promise<void>;
}

export function createMatchStore(db: Db): MatchStore {
  return {
    async saveMatch({ seed, playerIds, result }) {
      await db.match.create({
        data: {
          seed,
          player0Id: playerIds[0],
          player1Id: playerIds[1],
          winnerTeam: result.winner,
          result: result as unknown as Prisma.InputJsonValue,
        },
      });
    },
  };
}
