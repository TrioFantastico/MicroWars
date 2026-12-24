import { randomUUID } from 'node:crypto';
import { balance, type Balance } from '@microwars/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { signToken } from './auth/token.js';
import { config } from './config.js';
import { createDb, type Db } from './db/client.js';
import { createPlayerStore, withFreeChampions, type PlayerProfile } from './db/players.js';
import { createMatchRoom, type MatchRoomDeps } from './rooms/MatchRoom.js';

// balance.json'a yeni şampiyon eklenince sunucu ek kod istemeden çalışmalı (#117).
// Deneme şampiyonu yalnız buradaki kopyalara eklenir; gerçek balance değişmez.
const TRIAL = 'deneme';
const COST = 700;

function withTrial(unlockCost: number): Balance {
  const copy = structuredClone(balance);
  copy.champions[TRIAL] = { ...copy.champions['barbar']!, unlockCost };
  return copy;
}
const lockedBalance = withTrial(COST);
const freeBalance = withTrial(0);

/** Deneme şampiyonu dışında yalnız bedelsiz şampiyonlar: ret nedeni yalnız deneme olabilir. */
const squad = [TRIAL, 'barbar', 'barbar', 'okcu', 'goblin'];

const unused = () => Promise.reject(new Error('bu testte kullanılmaz'));

/** Odaya giriş denetimi (açma ve katılma aynı yerden geçer); kabul edilen kadroyu döner. */
async function enter(
  playerId: string,
  roomBalance: Balance,
  getProfile: MatchRoomDeps['players']['getProfile'],
) {
  const room = createMatchRoom({
    players: { getProfile, getVillage: unused },
    matches: { saveMatch: unused },
    raids: { settleRaid: unused },
    balance: roomBalance,
  });
  const auth = (await room.onAuth('', { token: signToken(playerId), squad }, {} as never)) as {
    squad: { championId: string; level: number }[];
  };
  return auth.squad;
}

beforeAll(() => {
  config.sessionSecret = 'test-secret';
  config.enforceChampionLocks = true;
});

afterEach(() => {
  config.enforceChampionLocks = true;
});

describe('yeni şampiyon: kadro doğrulama', () => {
  const profile = (...championIds: string[]): PlayerProfile => ({
    id: 'p',
    name: 'p',
    gold: 0,
    wood: 0,
    champions: championIds.map((championId) => ({ championId, level: 1 })),
  });
  const starters = ['barbar', 'okcu', 'goblin'];

  it('kilitliyken reddedilir, açılınca kabul edilir', async () => {
    await expect(enter('p', lockedBalance, async () => profile(...starters))).rejects.toThrow(
      `şampiyon kilitli: ${TRIAL}`,
    );
    const accepted = await enter('p', lockedBalance, async () => profile(...starters, TRIAL));
    expect(accepted[0]).toEqual({ championId: TRIAL, level: 1 });
  });

  it('kilit kontrolü kapalıyken kilitli şampiyon da kabul edilir', async () => {
    config.enforceChampionLocks = false;
    const accepted = await enter('p', lockedBalance, async () => profile(...starters));
    expect(accepted.map((s) => s.championId)).toEqual(squad);
  });

  it("balance'ta olmayan şampiyon reddedilir", async () => {
    await expect(enter('p', balance, async () => profile(...starters, TRIAL))).rejects.toThrow(
      'Geçersiz kadro',
    );
  });
});

describe('withFreeChampions', () => {
  it('eksik bedelsiz şampiyonu ekler, kayıttaki seviyeyi korur, bedelliyi eklemez', () => {
    const owned = [
      { championId: 'barbar', level: 2 },
      { championId: 'goblin', level: 1 },
      { championId: 'okcu', level: 1 },
    ];
    expect(withFreeChampions(owned, freeBalance)).toEqual([
      owned[0],
      { championId: TRIAL, level: 1 },
      owned[1],
      owned[2],
    ]);
    expect(withFreeChampions(owned, lockedBalance)).toEqual(owned);
  });
});

// Gerçek Postgres ister; yalnızca TEST_DATABASE_URL verilince çalışır.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('yeni şampiyon: hesaplar (Postgres)', () => {
  const devicePrefix = `test-yeni-${randomUUID()}`;
  let db: Db;

  beforeAll(() => {
    db = createDb(url);
  });

  afterAll(async () => {
    await db.player.deleteMany({ where: { deviceId: { startsWith: devicePrefix } } });
    await db.$disconnect();
  });

  /** Yeni şampiyondan önce açılmış hesap: gerçek balance ile oluşur, deneme kaydı yoktur. */
  async function oldAccount(gold: number) {
    const deviceId = `${devicePrefix}-${randomUUID()}`;
    const { id } = await createPlayerStore(db, balance).findOrCreateGuest({
      deviceId,
      name: 'Eski',
    });
    await db.player.update({ where: { id }, data: { gold } });
    return { id, deviceId };
  }
  const owns = (player: PlayerProfile | null) =>
    player!.champions.some((c) => c.championId === TRIAL);

  it('eski hesapta bedelli şampiyon kilitlidir: açılınca bedel düşer, kadroya girer', async () => {
    const store = createPlayerStore(db, lockedBalance);
    const { id } = await oldAccount(COST + 50);
    expect(owns(await store.getProfile(id))).toBe(false);
    await expect(enter(id, lockedBalance, store.getProfile)).rejects.toThrow('şampiyon kilitli');

    const result = await store.unlockChampion(id, TRIAL);
    expect(result).toMatchObject({ ok: true, player: { gold: 50 } });
    expect(await store.getProfile(id)).toEqual(result.ok && result.player);
    expect((await enter(id, lockedBalance, store.getProfile))[0]!.championId).toBe(TRIAL);

    // İkinci istek yeniden ödetmez.
    expect(await store.unlockChampion(id, TRIAL)).toEqual({ ok: false, error: 'alreadyUnlocked' });
    expect((await store.getProfile(id))!.gold).toBe(50);
  });

  it('altın bir eksikse açılmaz, altın düşmez, kadroda reddedilir', async () => {
    const store = createPlayerStore(db, lockedBalance);
    const { id } = await oldAccount(COST - 1);
    expect(await store.unlockChampion(id, TRIAL)).toEqual({
      ok: false,
      error: 'insufficientGold',
    });
    const player = await store.getProfile(id);
    expect(player!.gold).toBe(COST - 1);
    expect(owns(player)).toBe(false);
    await expect(enter(id, lockedBalance, store.getProfile)).rejects.toThrow('şampiyon kilitli');
  });

  it('eski hesapta bedelsiz şampiyon açıktır ve kadroya girer', async () => {
    const store = createPlayerStore(db, freeBalance);
    const { id, deviceId } = await oldAccount(10);
    const player = await store.getProfile(id);
    expect(player!.champions).toContainEqual({ championId: TRIAL, level: 1 });
    expect(await store.findGuest(deviceId)).toEqual(player);
    expect(await store.findOrCreateGuest({ deviceId, name: 'Eski' })).toEqual(player);
    expect((await enter(id, freeBalance, store.getProfile))[0]).toEqual({
      championId: TRIAL,
      level: 1,
    });
  });

  it('eski hesap başka şampiyon açınca dönen profilde bedelsiz şampiyon durur', async () => {
    const store = createPlayerStore(db, freeBalance);
    const { id } = await oldAccount(balance.champions['dev']!.unlockCost);
    const result = await store.unlockChampion(id, 'dev');
    expect(result).toMatchObject({ ok: true, player: { gold: 0 } });
    expect(result.ok && owns(result.player)).toBe(true);
  });

  it('bedelsiz şampiyon eski hesaptan altın düşürmez', async () => {
    const store = createPlayerStore(db, freeBalance);
    const { id } = await oldAccount(10);
    await store.unlockChampion(id, TRIAL);
    const player = await store.getProfile(id);
    expect(player!.gold).toBe(10);
    expect(player!.champions.filter((c) => c.championId === TRIAL)).toHaveLength(1);
  });

  it('yeni hesap: bedelsiz şampiyon açık, bedelli kilitli başlar', async () => {
    for (const [b, open] of [
      [freeBalance, true],
      [lockedBalance, false],
    ] as const) {
      const store = createPlayerStore(db, b);
      const player = await store.findOrCreateGuest({
        deviceId: `${devicePrefix}-${randomUUID()}`,
        name: 'Yeni',
      });
      expect(owns(player)).toBe(open);
    }
  });
});
