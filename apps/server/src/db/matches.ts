import type { BattleResult, Resources } from '@microwars/shared';
import type { Prisma } from '../generated/prisma/client.js';
import type { Db } from './client.js';

/** Match.seed Postgres Int'tir: tohum [0, MAX_SEED) aralığında üretilir. */
export const MAX_SEED = 2 ** 31;

export interface MatchRecord {
  seed: number;
  /** Takım sırasına göre oyuncu id'leri. */
  playerIds: readonly [string, string];
  result: BattleResult;
  /** Takım sırasına göre bakiyelere eklenecek ödüller. */
  rewards: readonly [Resources, Resources];
}

export interface MatchStore {
  /** Maçı kaydeder, ödülleri dağıtır ve maç id'sini döner; ikisi birden olur ya da hiçbiri olmaz. */
  saveMatch(record: MatchRecord): Promise<string>;
}

export function createMatchStore(db: Db): MatchStore {
  return {
    async saveMatch({ seed, playerIds, result, rewards }) {
      const payouts = [
        { id: playerIds[0], reward: rewards[0] },
        { id: playerIds[1], reward: rewards[1] },
      ];
      // Sabit kilit sırası: aynı oyuncuların eşzamanlı maçları birbirini kilitlemez.
      payouts.sort((a, b) => (a.id < b.id ? -1 : 1));
      const [match] = await db.$transaction([
        db.match.create({
          data: {
            seed,
            player0Id: playerIds[0],
            player1Id: playerIds[1],
            winnerTeam: result.winner,
            result: result as unknown as Prisma.InputJsonValue,
          },
        }),
        ...payouts.map(({ id, reward }) =>
          db.player.update({
            where: { id },
            data: { gold: { increment: reward.gold }, wood: { increment: reward.wood } },
          }),
        ),
      ]);
      return match.id;
    },
  };
}
