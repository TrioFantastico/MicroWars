import type { Balance, RaidResult, Resources } from '@microwars/shared';
import { raidTransfers, type RaidTransfers } from '../economy.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Db } from './client.js';

export interface RaidSettlement {
  /** saveMatch'in döndürdüğü id; saldıran maçın kazananı, savunmacı kaybedenidir. */
  matchId: string;
  result: RaidResult;
}

export interface RaidStore {
  /**
   * Baskın ekonomisini güncel bakiyelerle hesaplayıp iki oyuncuya birden uygular; ya ikisi ya
   * hiçbiri. Baskın sonucu maç kaydına aynı transaction'da yazılır. Maç başına bir kez öder: ikinci çağrı (ya da olmayan maç) hata fırlatır.
   */
  settleRaid(settlement: RaidSettlement): Promise<RaidTransfers>;
}

export function createRaidStore(db: Db, balance: Balance): RaidStore {
  return {
    settleRaid: ({ matchId, result }) =>
      db.$transaction(async (tx) => {
        // Koşul güncellemenin içinde: eşzamanlı ikinci çağrı satır kilidinde bekler, sonra 0 satır bulur.
        const [match] = await tx.match.updateManyAndReturn({
          where: { id: matchId, raidSettledAt: null },
          data: {
            raidSettledAt: new Date(),
            raidResult: result as unknown as Prisma.InputJsonValue,
          },
          select: { player0Id: true, player1Id: true, winnerTeam: true },
        });
        if (!match) throw new Error(`baskın zaten ödendi veya maç yok: ${matchId}`);
        const [attackerId, defenderId] =
          match.winnerTeam === 0
            ? [match.player0Id, match.player1Id]
            : [match.player1Id, match.player0Id];

        // %5 sınırı güncel kasadan hesaplansın diye satırlar okunurken kilitlenir. Kilit sırası
        // saveMatch ile aynı (id); NO KEY, Match eklemesinin yabancı anahtar kilidiyle çakışmaz.
        const rows = await tx.$queryRaw<(Resources & { id: string })[]>`
          SELECT "id", "gold", "wood" FROM "Player"
          WHERE "id" IN (${attackerId}, ${defenderId})
          ORDER BY "id" COLLATE "C"
          FOR NO KEY UPDATE`;
        const attacker = rows.find((row) => row.id === attackerId);
        const defender = rows.find((row) => row.id === defenderId);
        if (!attacker || !defender) throw new Error('baskın oyuncusu bulunamadı');

        const transfers = raidTransfers(result, attacker, defender, balance);
        const { loot, fromDefender, conquestBonus } = transfers;
        // Mutlak değer değil fark yazılır: geliştirmede iki koltukta aynı oyuncu olabilir.
        await tx.player.update({
          where: { id: attackerId },
          data: {
            gold: { increment: loot.gold + (conquestBonus?.gold ?? 0) },
            wood: { increment: loot.wood + (conquestBonus?.wood ?? 0) },
          },
        });
        await tx.player.update({
          where: { id: defenderId },
          data: {
            gold: { decrement: fromDefender.gold },
            wood: { decrement: fromDefender.wood },
          },
        });
        return transfers;
      }),
  };
}
