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

  it('maçı en büyük tohumla ve tam sonuçla kaydeder', async () => {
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
    const playerIds = [ids[0]!, ids[1]!] as const;
    await createMatchStore(db).saveMatch({ seed: MAX_SEED - 1, playerIds, result });
    const saved = await db.match.findMany({ where: { player0Id: ids[0]! } });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      seed: MAX_SEED - 1,
      player1Id: ids[1],
      winnerTeam: 1,
      result,
    });
  });
});
