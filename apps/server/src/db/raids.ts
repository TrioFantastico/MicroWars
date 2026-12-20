import type { Balance, RaidResult, Resources } from '@microwars/shared';
import { raidTransfers, type RaidTransfers } from '../economy.js';
import type { Db } from './client.js';

export interface RaidSettlement {
  attackerId: string;
  defenderId: string;
  result: RaidResult;
}

export interface RaidStore {
  /**
   * Baskın ekonomisini güncel bakiyelerle hesaplayıp iki oyuncuya birden uygular; ya ikisi ya
   * hiçbiri. Her çağrı yeniden öder: baskın başına bir kez, meydan ödülü yazıldıktan sonra çağrılır.
   */
  settleRaid(settlement: RaidSettlement): Promise<RaidTransfers>;
}

export function createRaidStore(db: Db, balance: Balance): RaidStore {
  return {
    settleRaid: ({ attackerId, defenderId, result }) =>
      db.$transaction(async (tx) => {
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
