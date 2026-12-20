import { randomUUID } from 'node:crypto';
import { balance, type BattleResult, type RaidResult, type Resources } from '@microwars/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { raidTransfers } from '../economy.js';
import { createDb, type Db } from './client.js';
import { createMatchStore } from './matches.js';
import { createPlayerStore } from './players.js';
import { createRaidStore } from './raids.js';

// Gerçek Postgres ister; yalnızca TEST_DATABASE_URL verilince çalışır.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('RaidStore (Postgres)', () => {
  const start: Resources = { gold: 5000, wood: 3000 };
  const result: RaidResult = {
    endTick: 100,
    reason: 'allDestroyed',
    structureDamage: {},
    destroyedStructureIds: [],
    townHallDestroyed: true,
    loot: { gold: 2000, wood: 1500 },
  };
  let db: Db;
  let a: string;
  let b: string;

  beforeAll(async () => {
    db = createDb(url);
    const players = createPlayerStore(db, balance);
    const guest = () =>
      players.findOrCreateGuest({ deviceId: `test-${randomUUID()}`, name: 'Baskın' });
    a = (await guest()).id;
    b = (await guest()).id;
  });

  beforeEach(async () => {
    await db.player.updateMany({ where: { id: { in: [a, b] } }, data: start });
  });

  afterAll(async () => {
    await db.match.deleteMany({ where: { player0Id: { in: [a, b] } } });
    await db.player.deleteMany({ where: { id: { in: [a, b] } } });
    await db.$disconnect();
  });

  const balanceOf = (id: string) =>
    db.player.findUniqueOrThrow({ where: { id }, select: { gold: true, wood: true } });
  const settle = (attackerId: string, defenderId: string) =>
    createRaidStore(db, balance).settleRaid({ attackerId, defenderId, result });

  it('hesaplanan transferleri iki bakiyeye yazar ve döner', async () => {
    const transfers = await settle(a, b);
    expect(transfers).toEqual(raidTransfers(result, start, start, balance));
    expect(await balanceOf(a)).toEqual(transfers.after.attacker);
    expect(await balanceOf(b)).toEqual(transfers.after.defender);
  });

  it('oyunculardan biri yoksa hiçbir bakiye değişmez', async () => {
    await expect(settle(a, randomUUID())).rejects.toThrow('bulunamadı');
    await expect(settle(randomUUID(), a)).rejects.toThrow('bulunamadı');
    expect(await balanceOf(a)).toEqual(start);
  });

  it('eşzamanlı baskınlarda kayıp sınırı her seferinde güncel kasadan hesaplanır', async () => {
    await Promise.all(Array.from({ length: 8 }, () => settle(a, b)));
    let attacker = start;
    let defender = start;
    for (let i = 0; i < 8; i++) {
      ({ attacker, defender } = raidTransfers(result, attacker, defender, balance).after);
    }
    expect(await balanceOf(a)).toEqual(attacker);
    expect(await balanceOf(b)).toEqual(defender);
  });

  it('ters yönlü baskınlar ve maç kayıtları aynı anda kilitlenmeden biter', async () => {
    const battle: BattleResult = { winner: 0, reason: 'elimination', endTick: 1, slots: [[], []] };
    const reward: Resources = { gold: 1, wood: 1 };
    const matches = createMatchStore(db);
    const transfers = await Promise.all(
      Array.from({ length: 10 }, async (_, i) => {
        const [x, y] = i % 2 ? ([a, b] as const) : ([b, a] as const);
        const [settled] = await Promise.all([
          settle(x, y),
          matches.saveMatch({
            seed: i,
            playerIds: [x, y],
            result: battle,
            rewards: [reward, reward],
          }),
        ]);
        return settled;
      }),
    );
    // Toplam altın: yalnızca sistemin ürettiği ve ödüller kadar artar.
    const produced = transfers.reduce(
      (sum, t) => sum + t.fromSystem.gold + (t.conquestBonus?.gold ?? 0),
      0,
    );
    const [endA, endB] = [await balanceOf(a), await balanceOf(b)];
    expect(endA.gold + endB.gold).toBe(2 * start.gold + produced + 20 * reward.gold);
  });

  it('iki koltukta aynı oyuncu varsa (geliştirme) kazanç ve kayıp aynı bakiyeye yazılır', async () => {
    const { fromSystem, conquestBonus } = await settle(a, a);
    expect(await balanceOf(a)).toEqual({
      gold: start.gold + fromSystem.gold + conquestBonus!.gold,
      wood: start.wood + fromSystem.wood + conquestBonus!.wood,
    });
  });
});
