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
  const battle: BattleResult = { winner: 0, reason: 'elimination', endTick: 1, slots: [[], []] };
  const none: Resources = { gold: 0, wood: 0 };
  const saveMatch = (
    player0: string,
    player1: string,
    winner: BattleResult['winner'] = 0,
    reward = none,
  ) =>
    createMatchStore(db).saveMatch({
      seed: 1,
      playerIds: [player0, player1],
      result: { ...battle, winner },
      rewards: [reward, reward],
    });
  const settleMatch = (matchId: string) =>
    createRaidStore(db, balance).settleRaid({ matchId, result });
  const settle = async (attackerId: string, defenderId: string) =>
    settleMatch(await saveMatch(attackerId, defenderId));

  it('hesaplanan transferleri iki bakiyeye yazar ve döner', async () => {
    const transfers = await settle(a, b);
    expect(transfers).toEqual(raidTransfers(result, start, start, balance));
    expect(await balanceOf(a)).toEqual(transfers.after.attacker);
    expect(await balanceOf(b)).toEqual(transfers.after.defender);
  });

  it('kazanan takım 1 ise saldıran odaya katılan oyuncudur', async () => {
    const transfers = await settleMatch(await saveMatch(a, b, 1));
    expect(await balanceOf(b)).toEqual(transfers.after.attacker);
    expect(await balanceOf(a)).toEqual(transfers.after.defender);
  });

  it('aynı maç ikinci kez ödenmez', async () => {
    const matchId = await saveMatch(a, b);
    const { after } = await settleMatch(matchId);
    const match = await db.match.findUniqueOrThrow({ where: { id: matchId } });
    expect(match.raidSettledAt).not.toBeNull();
    expect(match.raidResult).toEqual(result);
    await expect(settleMatch(matchId)).rejects.toThrow('zaten ödendi');
    expect(await balanceOf(a)).toEqual(after.attacker);
    expect(await balanceOf(b)).toEqual(after.defender);
  });

  it('aynı maç için eşzamanlı çağrılardan yalnızca biri öder', async () => {
    const matchId = await saveMatch(a, b);
    const calls = await Promise.allSettled(Array.from({ length: 8 }, () => settleMatch(matchId)));
    expect(calls.filter((call) => call.status === 'fulfilled')).toHaveLength(1);
    const { after } = raidTransfers(result, start, start, balance);
    expect(await balanceOf(a)).toEqual(after.attacker);
    expect(await balanceOf(b)).toEqual(after.defender);
  });

  it('maç yoksa hata verir', async () => {
    await expect(settleMatch(randomUUID())).rejects.toThrow('maç yok');
  });

  it('ödeme yarıda kalırsa maç ödenmiş sayılmaz', async () => {
    const matchId = await saveMatch(a, b);
    // Int sınırını aşan ganimet bakiye güncellemesini düşürür.
    const overflow = { ...result, loot: { gold: 2 ** 31, wood: 0 } };
    await expect(
      createRaidStore(db, balance).settleRaid({ matchId, result: overflow }),
    ).rejects.toThrow();
    const match = await db.match.findUniqueOrThrow({ where: { id: matchId } });
    expect(match).toMatchObject({ raidSettledAt: null, raidResult: null });
    expect(await balanceOf(a)).toEqual(start);
    expect(await balanceOf(b)).toEqual(start);
    await settleMatch(matchId);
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
    const reward: Resources = { gold: 1, wood: 1 };
    const transfers = await Promise.all(
      Array.from({ length: 10 }, async (_, i) => {
        const [x, y] = i % 2 ? ([a, b] as const) : ([b, a] as const);
        const [settled] = await Promise.all([settle(x, y), saveMatch(x, y, 0, reward)]);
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
