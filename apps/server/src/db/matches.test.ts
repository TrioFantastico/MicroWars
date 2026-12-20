import { randomUUID } from 'node:crypto';
import { balance, type BattleResult } from '@microwars/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from './client.js';
import { createMatchStore, MAX_SEED } from './matches.js';
import { createPlayerStore } from './players.js';

// Gerçek Postgres ister; yalnızca TEST_DATABASE_URL verilince çalışır.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('MatchStore (Postgres)', () => {
  const ids: string[] = [];
  let db: Db;

  beforeAll(async () => {
    db = createDb(url);
    const players = createPlayerStore(db, balance);
    for (const name of ['A', 'B']) {
      const player = await players.findOrCreateGuest({ deviceId: `test-${randomUUID()}`, name });
      ids.push(player.id);
    }
  });

  afterAll(async () => {
    await db.match.deleteMany({ where: { player0Id: { in: ids } } });
    await db.player.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  });

  const result: BattleResult = {
    winner: 1,
    reason: 'elimination',
    endTick: 42,
    slots: [
      [{ slot: 0, championId: 'dev', level: 2, startCount: 2, dead: 2, survivors: [] }],
      [
        {
          slot: 0,
          championId: 'okcu',
          level: 1,
          startCount: 6,
          dead: 5,
          survivors: [{ hp: 12.5, maxHp: 90 }],
        },
      ],
    ],
  };
  const { battleWin, battleLoss } = balance.economy;
  const rewards = [battleLoss, battleWin] as const;
  const balanceOf = (id: string) =>
    db.player.findUniqueOrThrow({ where: { id }, select: { gold: true, wood: true } });

  it('maçı en büyük tohumla ve tam sonuçla kaydeder, ödülleri bakiyelere ekler', async () => {
    const playerIds = [ids[0]!, ids[1]!] as const;
    const before = await Promise.all(playerIds.map(balanceOf));
    await createMatchStore(db).saveMatch({ seed: MAX_SEED - 1, playerIds, result, rewards });
    expect(await Promise.all(playerIds.map(balanceOf))).toEqual(
      before.map(({ gold, wood }, team) => ({
        gold: gold + rewards[team]!.gold,
        wood: wood + rewards[team]!.wood,
      })),
    );
    const saved = await db.match.findMany({ where: { player0Id: ids[0]! } });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      seed: MAX_SEED - 1,
      player1Id: ids[1],
      winnerTeam: 1,
      result,
    });
  });

  it('oyunculardan biri yoksa ne maç ne ödül yazılır', async () => {
    const id = ids[0]!;
    const before = await balanceOf(id);
    const matchCount = await db.match.count({ where: { player0Id: id } });
    const playerIds = [id, randomUUID()] as const;
    await expect(
      createMatchStore(db).saveMatch({ seed: 1, playerIds, result, rewards }),
    ).rejects.toThrow();
    expect(await balanceOf(id)).toEqual(before);
    expect(await db.match.count({ where: { player0Id: id } })).toBe(matchCount);
  });

  it('aynı oyuncuların eşzamanlı maçlarında hiçbir ödül kaybolmaz', async () => {
    const [a, b] = [ids[0]!, ids[1]!];
    const before = await balanceOf(a);
    const store = createMatchStore(db);
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        store.saveMatch({ seed: i, playerIds: i % 2 ? [a, b] : [b, a], result, rewards }),
      ),
    );
    expect(await balanceOf(a)).toEqual({
      gold: before.gold + 5 * (battleWin.gold + battleLoss.gold),
      wood: before.wood + 5 * (battleWin.wood + battleLoss.wood),
    });
  });
});
