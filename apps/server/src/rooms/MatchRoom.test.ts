import { randomUUID } from 'node:crypto';
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';
import { matchMaker, Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { WebSocketTransport } from '@colyseus/ws-transport';
import {
  balance,
  ClientMessage,
  createDefaultVillage,
  ROOM_NAME,
  ServerMessage,
  type Balance,
  type BattleEvent,
  type BattleResult,
  type Command,
  type MatchInput,
  type MatchReport,
  type Placement,
  type RaidInput,
  type ServerMessagePayloads,
  type TransitionResult,
} from '@microwars/shared';
import { runBattle, runRaid, transition } from '@microwars/sim';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { signToken } from '../auth/token.js';
import { config } from '../config.js';
import { createDb, type Db } from '../db/client.js';
import { createMatchStore, type MatchRecord } from '../db/matches.js';
import { createPlayerStore, type PlayerProfile } from '../db/players.js';
import { createRaidStore, type RaidSettlement } from '../db/raids.js';
import { NO_RESOURCES, raidTransfers, sumResources, type RaidTransfers } from '../economy.js';
import { createMatchRoom, QUICK_MODE } from './MatchRoom.js';
import type { MatchState } from './MatchState.js';

const squad = ['barbar', 'barbar', 'okcu', 'dev', 'buyucu'];

/**
 * Yerleşim uzun tutulur ki testler süre dolmadan mesaj yollasın. Diğer aşamalar yayın
 * aralığından (100 ms) uzun olmalı, yoksa istemci aşamayı hiç görmeyebilir.
 */
const testBalance: Balance = {
  ...balance,
  timings: {
    introSeconds: 0.3,
    placementSeconds: 2,
    battleMaxSeconds: 0.3,
    transitionSeconds: 0.3,
    raidMaxSeconds: 0.3,
  },
};

/** Hızlı ve yok etmeyle biten savaş: birlikler güçlü, meteor çabuk düşer. */
const battleBalance: Balance = {
  ...testBalance,
  timings: { ...testBalance.timings, battleMaxSeconds: 20 },
  champions: Object.fromEntries(
    Object.entries(balance.champions).map(([id, c]) => [
      id,
      { ...c, damage: c.damage * 5, speed: c.speed * 3 },
    ]),
  ),
  abilities: Object.fromEntries(
    Object.entries(balance.abilities).map(([id, a]) => [id, { ...a, delay: 0.5 }]),
  ),
};
// Koordinatlar arena ölçüsünden: takım 0 alt yarı (y büyük), takım 1 üst yarı.
const arena = balance.arenas['acik_ova']!;
const CX = arena.width / 2;
/** Takım 0 ve takım 1 yarılarının ön hatları. */
const FRONT0 = (arena.height + arena.neutralDepth) / 2;
const FRONT1 = (arena.height - arena.neutralDepth) / 2;
/** Yarıların ortası. */
const MID0 = (FRONT0 + arena.height) / 2;
const MID1 = FRONT1 / 2;

const BATTLE_ROOM = 'battle-test';
/** Aynı savaş, yeniden bağlanma süresi kısa. */
const IMPATIENT_ROOM = 'impatient-test';
const RECONNECT_SECONDS = 0.4;
/** Kısa savaş, uzun geçiş: karar süre dolmadan verilebilsin. */
const DECISION_ROOM = 'decision-test';
const decisionBalance: Balance = {
  ...testBalance,
  timings: { ...testBalance.timings, transitionSeconds: 5 },
};

/** Birlikler köye hızla ulaşıp belediyeyi yıkar; savaş temas olmadan süreyle biter. */
const RAID_ROOM = 'raid-test';
const raidBalance: Balance = {
  ...testBalance,
  timings: { ...testBalance.timings, battleMaxSeconds: 0.1, raidMaxSeconds: 5 },
  champions: Object.fromEntries(
    Object.entries(balance.champions).map(([id, c]) => [
      id,
      { ...c, hp: c.hp * 50, damage: c.damage * 50, speed: c.speed * 20 },
    ]),
  ),
};
/**
 * Oyunun kendi değerleri; yalnızca bekleme aşamaları ve savaş kısa. Savaş temas olmadan bittiği
 * için kadro baskına eksiksiz gelir. Ödeme sahte değil: gerçek `raidTransfers`, bellekteki kasalar.
 */
const LOOT_ROOM = 'loot-test';
const lootBalance: Balance = {
  ...testBalance,
  timings: {
    ...testBalance.timings,
    battleMaxSeconds: 0.1,
    raidMaxSeconds: balance.timings.raidMaxSeconds,
  },
};
/** Savunmacı kasası: altında %5 sınırı, odunda %20 payı belirleyici olsun. */
const lootWallets = {
  attacker: { gold: 0, wood: 0 },
  defender: { gold: 1000, wood: 100_000 },
};
/** Baskın süresi hemen dolar, ağ payı uzundur. */
const GRACE_ROOM = 'grace-test';
const RAID_GRACE_SECONDS = 0.2;
/** Hızlı maç, rakip bekleme süresi kısa. */
const QUICK_IMPATIENT_ROOM = 'quick-impatient-test';
const QUICK_WAIT_SECONDS = 0.5;

/** Baskın odası, yeniden bağlanma süresi kısa. */
const RAID_IMPATIENT_ROOM = 'raid-impatient-test';
/** Aynı oda gerçek Postgres depolarıyla; yalnızca TEST_DATABASE_URL verilince tanımlanır. */
const RAID_DB_ROOM = 'raid-db-test';
const testDatabaseUrl = process.env.TEST_DATABASE_URL;

/** Her oyuncunun köyü ayırt edilebilsin diye savunma seviyeleri farklı. */
const villageOf = (playerId: string) => {
  const village = createDefaultVillage(balance);
  return {
    ...village,
    structures: village.structures.map((s) =>
      s.level ? { ...s, level: playerId === 'p0' ? 2 : 3 } : s,
    ),
  };
};
/** Sahte ödeme: raporda hangi kalemin nereye yazıldığı görülsün diye hepsi farklı. */
const transfers: RaidTransfers = {
  loot: { gold: 100, wood: 50 },
  fromDefender: { gold: 20, wood: 10 },
  fromSystem: { gold: 80, wood: 40 },
  conquestBonus: { gold: 7, wood: 3 },
  after: { attacker: NO_RESOURCES, defender: NO_RESOURCES },
};

const profiles = new Map<string, PlayerProfile>(
  ['p0', 'p1', 'p2'].map((id) => [
    id,
    { id, name: id, gold: 0, wood: 0, champions: [{ championId: 'barbar', level: 2 }] },
  ]),
);
/** squad'daki tüm şampiyonların kilidini açmış oyuncu. */
profiles.set('full', {
  id: 'full',
  name: 'full',
  gold: 0,
  wood: 0,
  champions: [...new Set(squad)].map((championId) => ({ championId, level: 1 })),
});

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

/** Sunucuya gecikmeli bağlantı (her yönde ms): canlıdaki ağ, yerel testte görünmeyen sırayı açar. */
async function laggyEndpoint(target: string, ms: number) {
  const pipe = (from: Socket, to: Socket) => {
    from.on('data', (data) => setTimeout(() => to.writable && to.write(data), ms));
    from.on('close', () => setTimeout(() => to.destroy(), ms));
    from.on('error', () => undefined);
  };
  const proxy = createServer((socket) => {
    const upstream = connect(Number(new URL(target).port), 'localhost');
    pipe(socket, upstream);
    pipe(upstream, socket);
  });
  await new Promise<void>((resolve) => proxy.listen(0, resolve));
  const { port } = proxy.address() as AddressInfo;
  return { endpoint: `ws://localhost:${port}`, close: () => proxy.close() };
}

describe('MatchRoom', () => {
  let server: Server;
  let endpoint: string;
  const open: Room[] = [];
  const saved: MatchRecord[] = [];
  const settled: RaidSettlement[] = [];
  let failSave = false;
  let failVillage = false;
  let failSettle = false;
  let db: Db | undefined;

  beforeAll(async () => {
    config.sessionSecret = 'test-secret';
    config.enforceChampionLocks = false;
    server = new Server({
      transport: new WebSocketTransport(),
      greet: false,
      gracefullyShutdown: false,
    });
    const players = {
      getProfile: async (id: string) => profiles.get(id) ?? null,
      getVillage: async (id: string) => (failVillage ? null : villageOf(id)),
    };
    const raids = {
      settleRaid: async (settlement: RaidSettlement) => {
        if (failSettle) throw new Error('veritabanı yok');
        settled.push(settlement);
        return transfers;
      },
    };
    const matches = {
      saveMatch: async (record: MatchRecord) => {
        if (failSave) throw new Error('veritabanı yok');
        saved.push(record);
        return `match-${saved.length}`;
      },
    };
    const deps = { players, matches, raids, raidGraceSeconds: RAID_GRACE_SECONDS };
    server.define(ROOM_NAME, createMatchRoom({ ...deps, balance: testBalance })).filterBy(['mode']);
    server
      .define(
        QUICK_IMPATIENT_ROOM,
        createMatchRoom({
          ...deps,
          balance: testBalance,
          quickWaitSeconds: QUICK_WAIT_SECONDS,
        }),
      )
      .filterBy(['mode']);
    server.define(BATTLE_ROOM, createMatchRoom({ ...deps, balance: battleBalance }));
    server.define(DECISION_ROOM, createMatchRoom({ ...deps, balance: decisionBalance }));
    server.define(RAID_ROOM, createMatchRoom({ ...deps, balance: raidBalance }));
    server.define(
      LOOT_ROOM,
      createMatchRoom({
        ...deps,
        balance: lootBalance,
        players: { ...players, getVillage: async () => createDefaultVillage(balance) },
        raids: {
          settleRaid: async (settlement: RaidSettlement) => {
            settled.push(settlement);
            const { attacker, defender } = lootWallets;
            return raidTransfers(settlement.result, attacker, defender, lootBalance);
          },
        },
      }),
    );
    server.define(
      GRACE_ROOM,
      createMatchRoom({ ...deps, balance: testBalance, raidGraceSeconds: 4 }),
    );
    server.define(
      IMPATIENT_ROOM,
      createMatchRoom({
        ...deps,
        balance: battleBalance,
        reconnectSeconds: RECONNECT_SECONDS,
      }),
    );
    const raidImpatient = { balance: raidBalance, reconnectSeconds: RECONNECT_SECONDS };
    server.define(RAID_IMPATIENT_ROOM, createMatchRoom({ ...deps, ...raidImpatient }));
    if (testDatabaseUrl) {
      db = createDb(testDatabaseUrl);
      server.define(
        RAID_DB_ROOM,
        createMatchRoom({
          ...raidImpatient,
          players: createPlayerStore(db, balance),
          matches: createMatchStore(db),
          raids: createRaidStore(db, balance),
        }),
      );
    }
    const port = await freePort();
    await server.listen(port);
    endpoint = `ws://localhost:${port}`;
  });

  afterEach(async () => {
    await Promise.all(open.splice(0).map((room) => room.leave().catch(() => undefined)));
    // Terk edilen savaşlar kapanırken kaydedilir; sonraki teste sızmasın.
    await until(() => expect(matchMaker.stats.local.roomCount).toBe(0));
    saved.length = 0;
    settled.length = 0;
    failSave = failVillage = failSettle = false;
    config.isProduction = false;
    config.enforceChampionLocks = false;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await server.gracefullyShutdown(false);
    await db?.$disconnect();
  });

  const options = (playerId: string, overrides: object = {}) => ({
    token: signToken(playerId),
    squad,
    ...overrides,
  });
  /** Odayı izler: durum + gelen hata ve rakip dizilimi mesajları. */
  const track = (room: Room) => {
    open.push(room);
    // Testler kopmayı ve dönüşü kendileri yönetir.
    room.reconnection.enabled = false;
    const errors: string[] = [];
    const reveals: ServerMessagePayloads['opponentPlacements'][] = [];
    room.onMessage(ServerMessage.Error, (m: ServerMessagePayloads['error']) => errors.push(m.code));
    room.onMessage(ServerMessage.OpponentPlacements, (m) => reveals.push(m));
    const batches: { events: BattleEvent[]; stateTick: number }[] = [];
    const results: { result: BattleResult; batchesBefore: number }[] = [];
    const reports: MatchReport[] = [];
    const transitions: { transition: TransitionResult; resultsBefore: number }[] = [];
    room.onMessage(ServerMessage.Transition, (m: TransitionResult) =>
      transitions.push({ transition: m, resultsBefore: results.length }),
    );
    const raidStarts: RaidInput[] = [];
    room.onMessage(ServerMessage.RaidStart, (input: RaidInput) => raidStarts.push(input));
    room.onMessage(ServerMessage.Report, (report: MatchReport) => reports.push(report));
    const state = () => room.state as unknown as MatchState;
    room.onMessage(ServerMessage.BattleEvents, (m: ServerMessagePayloads['battleEvents']) =>
      batches.push({ events: m.events, stateTick: state().battleTick }),
    );
    room.onMessage(ServerMessage.BattleResult, (result: BattleResult) =>
      results.push({ result, batchesBefore: batches.length }),
    );
    return { room, errors, reveals, batches, results, transitions, raidStarts, reports, state };
  };
  const create = async (overrides?: object, roomName: string = ROOM_NAME) =>
    track(await new Client(endpoint).create(roomName, options('p0', overrides)));
  const join = async (code: string, playerId = 'p1', overrides?: object) =>
    track(await new Client(endpoint).joinById(code, options(playerId, overrides)));
  const until = (check: () => void) => vi.waitFor(check, { timeout: 5000, interval: 10 });
  type Tracked = Awaited<ReturnType<typeof create>>;
  const untilPhase = (p: Tracked, phase: string) =>
    until(() => expect(p.state().phase).toBe(phase));
  /** Kimse çıkmadıysa takım sırasına göre ödüller. */
  const expectedRewards = ({ winner }: BattleResult) => {
    const { battleWin, battleLoss } = balance.economy;
    return winner === 0 ? [battleWin, battleLoss] : [battleLoss, battleWin];
  };
  const startMatch = async (roomName?: string, overrides: object = {}) => {
    const a = await create(overrides, roomName);
    const b = await join(a.room.roomId, 'p1', overrides);
    await Promise.all([untilPhase(a, 'placement'), untilPhase(b, 'placement')]);
    return { a, b };
  };

  it('6 haneli kodla açılır; açan takım 0, katılan takım 1 olur', async () => {
    const a = await create();
    expect(a.room.roomId).toMatch(/^\d{6}$/);
    await until(() => expect(a.state().code).toBe(a.room.roomId));
    expect(a.state().phase).toBe('waiting');

    const b = await join(a.room.roomId);
    await until(() => expect(b.state().players.size).toBe(2));
    expect(b.state().players.get(a.room.sessionId)).toMatchObject({ team: 0, connected: true });
    expect(b.state().players.get(b.room.sessionId)).toMatchObject({ team: 1, connected: true });
    expect([...b.state().players.get(a.room.sessionId)!.squad]).toEqual(squad);
  });

  it.each([
    ['token yok', { token: undefined }],
    ['token bozuk', { token: 'bozuk' }],
    ['oyuncu yok', { token: signToken('silinmis', { secret: 'test-secret' }) }],
    ['kadro yok', { squad: undefined }],
    ['kadro eksik', { squad: squad.slice(1) }],
    ['kadro geçersiz', { squad: Array(5).fill('barbar') }],
  ])('%s: açma ve katılma reddedilir, oda etkilenmez', async (_label, overrides) => {
    await expect(create(overrides)).rejects.toThrow();
    const a = await create();
    await expect(join(a.room.roomId, 'p1', overrides)).rejects.toThrow();
    await join(a.room.roomId);
    await until(() => expect(a.state().players.size).toBe(2));
  });

  it('kilit kontrolü açıkken kilitli şampiyonlu kadro reddedilir', async () => {
    config.enforceChampionLocks = true;
    await expect(create()).rejects.toThrow('okcu');
    const a = await create({ token: signToken('full') });
    await expect(join(a.room.roomId, 'p1')).rejects.toThrow('okcu');
    await join(a.room.roomId, 'full');
    await until(() => expect(a.state().players.size).toBe(2));
  });

  it('yanlış kod, üçüncü oyuncu ve kodsuz katılma reddedilir', async () => {
    await expect(join('000000')).rejects.toThrow();
    const a = await create();
    await expect(new Client(endpoint).join(ROOM_NAME, options('p1'))).rejects.toThrow();
    const b = await join(a.room.roomId);
    await expect(join(a.room.roomId, 'p2')).rejects.toThrow();

    // Biri ayrılsa da başlamış maça girilemez; maç sürer.
    await b.room.leave();
    await until(() => expect(a.state().players.get(b.room.sessionId)?.connected).toBe(false));
    await expect(join(a.room.roomId, 'p2')).rejects.toThrow();
    await untilPhase(a, 'placement');
  });

  it('hazır denmezse aşamalar sunucu süresiyle sonuca ilerler', async () => {
    const a = await create();
    const seen: { phase: string; left: number }[] = [];
    a.room.onStateChange(() => {
      const { phase, phaseEndsAt } = a.state();
      if (seen.at(-1)?.phase !== phase) seen.push({ phase, left: phaseEndsAt - Date.now() });
    });
    await join(a.room.roomId);
    await untilPhase(a, 'result');
    expect(seen.map((s) => s.phase).filter((p) => p !== 'waiting')).toEqual([
      'intro',
      'placement',
      'battle',
      'transition',
      'raid',
      'result',
    ]);
    const placement = seen.find((s) => s.phase === 'placement')!;
    expect(placement.left).toBeGreaterThan(1000);
    expect(placement.left).toBeLessThanOrEqual(2000);
    expect(a.state().phaseEndsAt).toBe(0);
  });

  it('iki oyuncu hazır deyince savaş erken başlar ve dizilimler açılır', async () => {
    const { a, b } = await startMatch();
    const placement: Placement = { slot: 0, x: arena.width / 4, y: MID0, count: 4 };
    a.room.send(ClientMessage.Place, { placements: [placement] });
    a.room.send(ClientMessage.Ready, {});
    await until(() => expect(b.state().players.get(a.room.sessionId)?.ready).toBe(true));
    expect(b.state().phase).toBe('placement');
    expect(b.reveals).toEqual([]);

    const endsAt = b.state().phaseEndsAt;
    b.room.send(ClientMessage.Ready, {});
    await Promise.all([untilPhase(a, 'battle'), until(() => expect(b.reveals).toHaveLength(1))]);
    expect(Date.now()).toBeLessThan(endsAt);

    expect(b.reveals[0]!.team).toBe(0);
    expect(b.reveals[0]!.placements[0]).toEqual(placement);
    const total = (slot: number) =>
      b.reveals[0]!.placements.filter((p) => p.slot === slot).reduce((sum, p) => sum + p.count, 0);
    squad.forEach((id, slot) => expect(total(slot)).toBe(balance.champions[id]!.capacity));
    await until(() => expect(a.reveals.map((r) => r.team)).toEqual([1]));
  });

  it('hatalı mesajlar reddedilir, geçerli yerleşim korunur', async () => {
    const a = await create();
    await until(() => expect(a.state().phase).toBe('waiting'));
    a.room.send(ClientMessage.Ready, {});
    await until(() => expect(a.errors).toEqual(['wrongPhase']));

    const b = await join(a.room.roomId);
    await untilPhase(b, 'placement');
    const valid: Placement = { slot: 1, x: arena.width / 4, y: MID1, count: 10 };
    b.room.send(ClientMessage.Place, { placements: [valid] });
    // Takım 1 için takım 0'ın yarı alanı, boş gövde ve bilinmeyen mesaj.
    b.room.send(ClientMessage.Place, { placements: [{ ...valid, y: MID0 }] });
    b.room.send(ClientMessage.Place);
    b.room.send('bilinmeyen', {});
    b.room.send(ClientMessage.Ready, {});
    b.room.send(ClientMessage.Place, { placements: [] });
    await until(() =>
      expect(b.errors).toEqual([
        'invalidPlacement',
        'invalidPlacement',
        'unsupportedMessage',
        'alreadyReady',
      ]),
    );
    a.room.send(ClientMessage.Ready, {});
    await until(() => expect(a.reveals).toHaveLength(1));
    expect(a.reveals[0]!.placements).toContainEqual(valid);
  });

  it('savaş: birimler, olaylar, sonuç ve maç kaydı motorla birebir aynıdır', async () => {
    const { a, b } = await startMatch(BATTLE_ROOM);
    expect(a.state().units.size).toBe(0);
    const placement: Placement = { slot: 0, x: CX, y: FRONT0 + 1, count: 10 };
    a.room.send(ClientMessage.Place, { placements: [placement] });
    a.room.send(ClientMessage.Ready, {});
    b.room.send(ClientMessage.Ready, {});
    const target = { abilityId: 'meteor', x: CX, y: FRONT1 - 3 };
    await until(() => expect(a.state().battleTick).toBeGreaterThan(3));
    a.room.send(ClientMessage.Ability, target);

    const capacity = squad.reduce((sum, id) => sum + balance.champions[id]!.capacity, 0);
    expect(a.state().units.size).toBe(2 * capacity);
    await vi.waitFor(() => expect(a.results).toHaveLength(1), { timeout: 20_000, interval: 10 });
    await until(() => expect(b.results).toHaveLength(1));

    const { result, batchesBefore } = a.results[0]!;
    expect(b.results[0]!.result).toEqual(result);
    expect(result.reason).toBe('elimination');
    expect(a.state().winner).toBe(result.winner);
    expect(a.state().battleTick).toBe(result.endTick);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      playerIds: ['p0', 'p1'],
      result,
      rewards: expectedRewards(result),
    });

    // Olaylar: boş mesaj yok, tick sıralı, durumdan ileride değil ve sonuçtan önce tamam.
    expect(b.batches.map((x) => x.events)).toEqual(a.batches.map((x) => x.events));
    expect(batchesBefore).toBe(a.batches.length);
    for (const { events, stateTick } of a.batches) {
      expect(events.length).toBeGreaterThan(0);
      for (const event of events) expect(event.tick).toBeLessThanOrEqual(stateTick);
    }
    const events = a.batches.flatMap((x) => x.events);
    const cast = events.find((e) => e.type === 'meteor' && e.phase === 'cast')!;

    // Aynı girdi + cast tick'indeki komut sim'de yeniden çalıştırılınca aynı savaş çıkar.
    const slots = squad.map((championId) => ({
      championId,
      level: championId === 'barbar' ? 2 : 1,
    }));
    const input: MatchInput = {
      seed: saved[0]!.seed,
      arenaId: Object.keys(balance.arenas)[0]!,
      players: [
        { squad: slots, placements: [placement] },
        { squad: slots, placements: [] },
      ],
    };
    const replay = runBattle(battleBalance, input, [
      { type: 'ability', tick: cast.tick, team: 0, ...target },
    ]);
    expect(replay.result).toEqual(result);
    // Hasardan yalnız okçu ve büyücünün vuruşları iletilir.
    const ranged = new Set<number | string>(
      replay.frames[0]!.units.filter((u) => ['okcu', 'buyucu'].includes(u.championId)).map(
        (u) => u.id,
      ),
    );
    const damage = replay.frames.flatMap((f) => f.events).filter((e) => e.type === 'damage');
    expect(damage.some((e) => ranged.has(e.sourceId))).toBe(true);
    expect(damage.some((e) => !ranged.has(e.sourceId))).toBe(true);
    const relayed = replay.frames
      .flatMap((frame) => frame.events)
      .filter(
        (e) =>
          e.type === 'meteor' ||
          e.type === 'death' ||
          (e.type === 'damage' && ranged.has(e.sourceId)),
      );
    expect(events).toEqual(relayed);
    expect(events.filter((e) => e.type === 'meteor')).toHaveLength(2);
    expect(events.some((e) => e.type === 'death')).toBe(true);
  }, 30_000);

  it('biçimsiz veya savaş dışı yetenek komutu reddedilir', async () => {
    const { a, b } = await startMatch(BATTLE_ROOM);
    const valid = { abilityId: 'meteor', x: CX, y: MID1 };
    a.room.send(ClientMessage.Ability, valid);
    await until(() => expect(a.errors).toEqual(['wrongPhase']));
    a.room.send(ClientMessage.Ready, {});
    b.room.send(ClientMessage.Ready, {});
    await untilPhase(a, 'battle');
    a.room.send(ClientMessage.Ability);
    a.room.send(ClientMessage.Ability, { ...valid, abilityId: 'constructor' });
    a.room.send(ClientMessage.Ability, { ...valid, x: NaN });
    a.room.send(ClientMessage.Ability, { ...valid, y: '7' });
    await until(() =>
      expect(a.errors).toEqual(['wrongPhase', ...Array<string>(4).fill('invalidAbility')]),
    );
  });

  it('maç sonunda herkese kendi kazancıyla bir rapor gelir', async () => {
    const { a, b } = await startMatch();
    a.room.send(ClientMessage.Ready, {});
    b.room.send(ClientMessage.Ready, {});
    await until(() => expect([a, b].map((p) => p.reports.length)).toEqual([1, 1]));
    expect(a.state().phase).toBe('result');
    const battle = a.results[0]!.result;
    const rewards = expectedRewards(battle);
    expect([a, b].map((p) => p.reports[0])).toEqual(
      rewards.map((earned) => ({
        winner: battle.winner,
        battle,
        raid: null,
        earned,
        defenderLoss: NO_RESOURCES,
        conquestBonus: null,
      })),
    );
  });

  describe('geçiş', () => {
    /** Savaşı bitmiş, geçişte bekleyen maç. */
    const startTransition = async () => {
      const { a, b } = await startMatch(DECISION_ROOM);
      a.room.send(ClientMessage.Ready, {});
      b.room.send(ClientMessage.Ready, {});
      await Promise.all([a, b].map((p) => until(() => expect(p.transitions).toHaveLength(1))));
      const [winner, loser] = a.results[0]!.result.winner === 0 ? [a, b] : [b, a];
      const seen: string[] = [];
      winner.room.onStateChange(() => seen.push(winner.state().phase));
      return { winner, loser, seen };
    };

    it('kazananın birlikleri sim ile aynı hesaplanır, iki oyuncuya da sonuçtan sonra gider', async () => {
      const { winner, loser } = await startTransition();
      const { result } = winner.results[0]!;
      expect(winner.state().phase).toBe('transition');
      for (const p of [winner, loser]) {
        expect(p.transitions).toEqual([
          { transition: transition(result, decisionBalance), resultsBefore: 1 },
        ]);
      }
    });

    it('vazgeçilirse baskın atlanır, ödül korunur', async () => {
      const { winner, loser, seen } = await startTransition();
      const endsAt = winner.state().phaseEndsAt;
      winner.room.send(ClientMessage.RaidDecision, { raid: false });
      await until(() => expect([winner, loser].map((p) => p.reports.length)).toEqual([1, 1]));
      expect(Date.now()).toBeLessThan(endsAt);
      expect(winner.state().phase).toBe('result');
      expect(seen).not.toContain('raid');
      expect(winner.reports[0]).toMatchObject({ raid: null, earned: balance.economy.battleWin });
    });

    it('kabul edilirse baskın süre dolmadan başlar', async () => {
      const { winner, loser } = await startTransition();
      const endsAt = winner.state().phaseEndsAt;
      winner.room.send(ClientMessage.RaidDecision, { raid: true });
      await untilPhase(loser, 'raid');
      expect(Date.now()).toBeLessThan(endsAt);
      await untilPhase(loser, 'result');
    });

    it('yenilenin, biçimsiz veya geçiş dışı karar reddedilir', async () => {
      const { winner, loser } = await startTransition();
      loser.room.send(ClientMessage.RaidDecision, { raid: false });
      winner.room.send(ClientMessage.RaidDecision);
      winner.room.send(ClientMessage.RaidDecision, { raid: 'false' });
      await until(() => {
        expect(loser.errors).toEqual(['notWinner']);
        expect(winner.errors).toEqual(['invalidRaidDecision', 'invalidRaidDecision']);
      });
      expect(winner.state().phase).toBe('transition');

      winner.room.send(ClientMessage.RaidDecision, { raid: false });
      winner.room.send(ClientMessage.RaidDecision, { raid: true });
      await until(() => expect(winner.errors.at(-1)).toBe('wrongPhase'));
      await untilPhase(winner, 'result');
    });

    it('kazanan kopukken karar beklenir; dönünce karar verebilir', async () => {
      const { winner, loser } = await startTransition();
      const token = winner.room.reconnectionToken;
      void winner.room.leave(false);
      await until(() =>
        expect(loser.state().players.get(winner.room.sessionId)?.connected).toBe(false),
      );
      expect(loser.state().phase).toBe('transition');
      const back = track(await new Client(endpoint).reconnect(token));
      back.room.send(ClientMessage.RaidDecision, { raid: false });
      await untilPhase(loser, 'result');
      // Kopmadan önce aldığı mesajlar tekrarlanmaz.
      expect(back.transitions).toEqual([]);
    });
  });

  describe('baskın', () => {
    /** Savaşı bitmiş maç; geçiş kısa, baskın kendiliğinden başlar. */
    const finishBattle = async (roomName = RAID_ROOM, overrides?: object) => {
      const { a, b } = await startMatch(roomName, overrides);
      a.room.send(ClientMessage.Ready, {});
      b.room.send(ClientMessage.Ready, {});
      await Promise.all([a, b].map((p) => until(() => expect(p.transitions).toHaveLength(1))));
      const [attacker, defender] = a.results[0]!.result.winner === 0 ? [a, b] : [b, a];
      const defenderId = defender === a ? 'p0' : 'p1';
      return { attacker, defender, defenderId };
    };
    const untilStart = (p: Tracked) => until(() => expect(p.raidStarts).toHaveLength(1));
    const untilReports = (...ps: Tracked[]) =>
      until(() => expect(ps.map((p) => p.reports.length)).toEqual(ps.map(() => 1)));
    const drop = (p: Tracked) => {
      const token = p.room.reconnectionToken;
      void p.room.leave(false);
      return token;
    };
    const untilDropped = (viewer: Tracked, p: Tracked) =>
      until(() => expect(viewer.state().players.get(p.room.sessionId)?.connected).toBe(false));
    /** Her slotu giriş şeridinden sırayla bırakır. */
    const commands: Command[] = squad.map((_, slot) => ({
      type: 'raidDrop',
      tick: slot + 1,
      slot,
      x: 1,
      y: balance.village.height / 2,
    }));
    const { battleWin, battleLoss } = balance.economy;
    const { loot, conquestBonus, fromDefender } = transfers;

    it('raidStart yalnızca saldırana, rakibin kayıtlı köyüyle gider', async () => {
      const { attacker, defender, defenderId } = await finishBattle();
      await untilStart(attacker);
      expect(attacker.raidStarts[0]).toEqual({
        seed: saved[0]!.seed,
        attacker: attacker.transitions[0]!.transition,
        village: villageOf(defenderId),
      });
      await untilPhase(defender, 'raid');
      attacker.room.send(ClientMessage.RaidSubmit, { commands: [] });
      await untilReports(attacker, defender);
      expect(defender.raidStarts).toEqual([]);
    });

    it('sonuç sunucunun simülasyonudur, bir kez ödenir ve raporlara yazılır', async () => {
      const { attacker, defender } = await finishBattle();
      await untilStart(attacker);
      const endsAt = attacker.state().phaseEndsAt;
      const claimed = { loot: { gold: 999_999, wood: 999_999 }, townHallDestroyed: true };
      attacker.room.send(ClientMessage.RaidSubmit, { commands, result: claimed, ...claimed });
      attacker.room.send(ClientMessage.RaidSubmit, { commands: [] });
      await untilReports(attacker, defender);
      expect(Date.now()).toBeLessThan(endsAt);
      await until(() => expect(attacker.errors).toEqual(['wrongPhase']));

      const { result } = runRaid(raidBalance, attacker.raidStarts[0]!, commands);
      expect(result.townHallDestroyed).toBe(true);
      expect(settled).toEqual([{ matchId: 'match-1', result }]);
      const shared = { raid: result, defenderLoss: fromDefender, conquestBonus };
      expect(attacker.reports[0]).toMatchObject({
        ...shared,
        earned: sumResources(battleWin, loot, conquestBonus),
      });
      expect(defender.reports[0]).toMatchObject({ ...shared, earned: battleLoss });
    });

    it('replay iki rapora da gider ve aynı sonucu üretir; kayda yazılmaz', async () => {
      const { attacker, defender } = await finishBattle();
      await untilStart(attacker);
      attacker.room.send(ClientMessage.RaidSubmit, {
        commands: commands.map((command) => ({ ...command, extra: 'x' })),
      });
      await untilReports(attacker, defender);
      for (const { reports } of [attacker, defender]) {
        const { raid, replay } = reports[0]!;
        // Komutlar sunucunun okuduğu halidir: fazla alanlar taşınmaz.
        expect(replay).toEqual({ input: attacker.raidStarts[0], commands });
        expect(runRaid(raidBalance, replay!.input, replay!.commands).result).toEqual(raid);
      }
      expect(Object.keys(settled[0]!)).toEqual(['matchId', 'result']);
    });

    it('goblin kadrosu varsayılan köyden ganimet alır; pay ve %5 sınırı bu ganimetten hesaplanır', async () => {
      const goblins = ['goblin', 'goblin', 'barbar', 'barbar', 'okcu'];
      const { attacker, defender } = await finishBattle(LOOT_ROOM, { squad: goblins });
      await untilStart(attacker);
      const input = attacker.raidStarts[0]!;
      expect(input.attacker.slots.map((slot) => slot.championId)).toEqual(goblins);
      expect(input.village).toEqual(createDefaultVillage(balance));
      attacker.room.send(ClientMessage.RaidSubmit, { commands });
      await untilReports(attacker, defender);

      const { result } = settled[0]!;
      expect(result).toEqual(runRaid(lootBalance, input, commands).result);
      const { gold, wood } = result.loot;
      for (const amount of [gold, wood]) {
        expect(amount).toBeGreaterThan(0);
        expect(Number.isInteger(amount)).toBe(true);
      }

      const { raidRealTransferRatio, defenderMaxLossRatio } = balance.economy;
      const share = Math.floor(gold * raidRealTransferRatio);
      const cap = Math.floor(lootWallets.defender.gold * defenderMaxLossRatio);
      expect(cap).toBeLessThan(share);
      const defenderLoss = { gold: cap, wood: Math.floor(wood * raidRealTransferRatio) };
      const bonus = result.townHallDestroyed ? balance.economy.conquestBonus : null;
      const shared = { raid: result, defenderLoss, conquestBonus: bonus };
      // Sınır saldıranın ganimetini azaltmaz.
      expect(attacker.reports[0]).toMatchObject({
        ...shared,
        earned: sumResources(battleWin, result.loot, bonus),
      });
      expect(defender.reports[0]).toMatchObject({ ...shared, earned: battleLoss });
    });

    it('raidOrder kendi tick’inde motora verilir: emirdeki yapı önce yıkılır', async () => {
      const { attacker } = await finishBattle();
      await untilStart(attacker);
      const input = attacker.raidStarts[0]!;
      const drop = commands[0]!;
      const ordered: Command[] = [
        drop,
        {
          type: 'raidOrder',
          tick: 2,
          slot: 0,
          target: { kind: 'structure', structureId: 'oduncu' },
        },
      ];
      attacker.room.send(ClientMessage.RaidSubmit, { commands: ordered });
      await untilReports(attacker);
      const { result } = settled[0]!;
      expect(result).toEqual(runRaid(raidBalance, input, ordered).result);
      expect(result.destroyedStructureIds[0]).toBe('oduncu');
      // Emir olmasa önce başka yapı yıkılırdı.
      const free = runRaid(raidBalance, input, [drop]).result;
      expect(free.destroyedStructureIds[0]).not.toBe('oduncu');
      expect(attacker.reports[0]!.raid).toEqual(result);
    });

    it('raidRetreat baskını o tick’te bitirir; o ana kadarki sonuç ödenir', async () => {
      const { attacker } = await finishBattle();
      await untilStart(attacker);
      const retreatTick = 12;
      const sent: Command[] = [
        commands[0]!,
        { type: 'raidRetreat', tick: retreatTick },
        // Geri çekildikten sonraki bırakma etkisizdir.
        { ...commands[1]!, tick: retreatTick + 1 },
      ];
      attacker.room.send(ClientMessage.RaidSubmit, { commands: sent });
      await untilReports(attacker);
      expect(settled).toHaveLength(1);
      const { result } = settled[0]!;
      expect(result).toEqual(runRaid(raidBalance, attacker.raidStarts[0]!, sent).result);
      expect(result).toMatchObject({ reason: 'retreat', endTick: retreatTick });
      expect(Object.values(result.structureDamage).some((damage) => damage > 0)).toBe(true);
      expect(attacker.reports[0]!.raid).toEqual(result);
    });

    it('savunanın, biçimsiz veya baskın dışı gönderim reddedilir; baskın sürer', async () => {
      const { attacker, defender } = await finishBattle();
      attacker.room.send(ClientMessage.RaidSubmit, { commands });
      await until(() => expect(attacker.errors).toEqual(['wrongPhase']));
      await untilStart(attacker);
      defender.room.send(ClientMessage.RaidSubmit, { commands });
      attacker.room.send(ClientMessage.RaidSubmit);
      attacker.room.send(ClientMessage.RaidSubmit, { commands: [{ type: 'raidDrop' }] });
      await until(() => {
        expect(defender.errors).toEqual(['notWinner']);
        expect(attacker.errors.slice(1)).toEqual(['invalidRaidCommands', 'invalidRaidCommands']);
      });
      expect(attacker.state().phase).toBe('raid');
      expect(settled).toEqual([]);
      attacker.room.send(ClientMessage.RaidSubmit, { commands });
      await untilReports(attacker);
      expect(settled).toHaveLength(1);
    });

    it('süre dolduktan sonra ağ payı içinde gelen komutlar kabul edilir', async () => {
      const { attacker } = await finishBattle(GRACE_ROOM);
      await untilStart(attacker);
      await until(() => expect(Date.now()).toBeGreaterThan(attacker.state().phaseEndsAt + 50));
      expect(attacker.state().phase).toBe('raid');
      attacker.room.send(ClientMessage.RaidSubmit, { commands });
      await untilReports(attacker);
      expect(settled).toHaveLength(1);
      expect(attacker.reports[0]!.raid).not.toBeNull();
    });

    it('komut hiç gelmezse pay dolunca ödemesiz biter, meydan ödülü kalır', async () => {
      const { attacker, defender } = await finishBattle(ROOM_NAME);
      await untilStart(attacker);
      const endsAt = attacker.state().phaseEndsAt;
      await untilReports(attacker, defender);
      expect(Date.now()).toBeGreaterThanOrEqual(endsAt + RAID_GRACE_SECONDS * 1000 - 20);
      expect(settled).toEqual([]);
      const empty = { raid: null, defenderLoss: NO_RESOURCES, conquestBonus: null };
      expect(attacker.reports[0]).toMatchObject({ ...empty, earned: battleWin });
      expect(defender.reports[0]).toMatchObject({ ...empty, earned: battleLoss });
      for (const p of [attacker, defender]) expect(p.reports[0]).not.toHaveProperty('replay');
    });

    it('kopan saldıran dönmezse süre dolunca ödemesiz biter', async () => {
      const { attacker, defender } = await finishBattle(ROOM_NAME);
      const token = drop(attacker);
      await untilReports(defender);
      expect(defender.reports[0]).toMatchObject({ raid: null, defenderLoss: NO_RESOURCES });
      expect(settled).toEqual([]);
      // Baskın bittikten sonra dönen, artık işe yaramayan raidStart'ı almaz.
      const back = track(await new Client(endpoint).reconnect(token));
      await untilReports(back);
      expect(back.reports[0]!.earned).toEqual(battleWin);
      expect(back.raidStarts).toEqual([]);
    });

    it('baskın başlarken kopuk saldıran dönünce raidStart alır ve baskını yapabilir', async () => {
      const { attacker, defender } = await finishBattle();
      const token = drop(attacker);
      await untilPhase(defender, 'raid');
      const back = track(await new Client(endpoint).reconnect(token));
      await untilStart(back);
      back.room.send(ClientMessage.RaidSubmit, { commands });
      await untilReports(back, defender);
      expect(settled).toHaveLength(1);
    });

    it('raidStart aldıktan sonra kopan saldıran dönünce aynısını yeniden alır', async () => {
      const { attacker, defender } = await finishBattle();
      await untilStart(attacker);
      const endsAt = defender.state().phaseEndsAt;
      const token = drop(attacker);
      await untilDropped(defender, attacker);
      const back = track(await new Client(endpoint).reconnect(token));
      await untilStart(back);
      expect(back.raidStarts).toEqual(attacker.raidStarts);
      expect(back.state().phaseEndsAt).toBe(endsAt);
      back.room.send(ClientMessage.RaidSubmit, { commands });
      await untilReports(back, defender);
      expect(settled).toHaveLength(1);
      expect(back.raidStarts).toHaveLength(1);
    });

    it('ağ gecikmeliyken yenileyen saldırana raidStart durumdan sonra gelir', async () => {
      const { attacker, defender } = await finishBattle();
      await untilStart(attacker);
      const token = drop(attacker);
      await untilDropped(defender, attacker);
      // Katılma onayı yayın aralığından (100 ms) geç ulaşır.
      const laggy = await laggyEndpoint(endpoint, 150);
      try {
        const back = track(await new Client(laggy.endpoint).reconnect(token));
        const phases: (string | undefined)[] = [];
        back.room.onMessage(ServerMessage.RaidStart, () => phases.push(back.state()?.phase));
        await untilStart(back);
        expect(phases).toEqual(['raid']);
        expect(back.raidStarts).toEqual(attacker.raidStarts);
      } finally {
        laggy.close();
      }
    });

    it('az süre kala yenileyen boş komut yollar: baskın ganimetsiz kapanır, rapor hemen gelir', async () => {
      const { attacker, defender } = await finishBattle();
      await untilStart(attacker);
      const endsAt = defender.state().phaseEndsAt;
      const token = drop(attacker);
      await untilDropped(defender, attacker);
      const back = track(await new Client(endpoint).reconnect(token));
      await untilStart(back);
      back.room.send(ClientMessage.RaidSubmit, { commands: [] });
      await untilReports(back, defender);
      expect(Date.now()).toBeLessThan(endsAt);
      expect(settled).toHaveLength(1);
      expect(settled[0]!.result.loot).toEqual(NO_RESOURCES);
      expect(back.reports[0]!.raid).toEqual(settled[0]!.result);
    });

    it('savunan kopsa da baskın sürer; raporu dönünce gelir', async () => {
      const { attacker, defender } = await finishBattle();
      await untilStart(attacker);
      const token = drop(defender);
      await untilDropped(attacker, defender);
      expect(attacker.state().phase).toBe('raid');
      attacker.room.send(ClientMessage.RaidSubmit, { commands });
      await untilReports(attacker);
      expect(settled).toHaveLength(1);
      const back = track(await new Client(endpoint).reconnect(token));
      await untilReports(back);
      expect(back.reports[0]).toMatchObject({ defenderLoss: fromDefender, earned: battleLoss });
      expect(back.raidStarts).toEqual([]);
    });

    /** Baskın sürerken savunanın odadan kalıcı çıkışı. */
    const exits = {
      'çıkıp yeni oda açar': async (attacker: Tracked, defender: Tracked, token: string) => {
        await defender.room.leave();
        await untilDropped(attacker, defender);
        await untilPhase(await create({ token }), 'waiting');
      },
      'sayfayı kapatır, dönüş süresi dolar': async (attacker: Tracked, defender: Tracked) => {
        const token = drop(defender);
        await untilDropped(attacker, defender);
        const room = matchMaker.getLocalRoomById(attacker.room.roomId);
        // SDK anahtarı "oda:anahtar" biçimindedir.
        const seatToken = token.split(':')[1]!;
        await until(() =>
          expect(room.hasReservedSeat(defender.room.sessionId, seatToken)).toBe(false),
        );
        await expect(new Client(endpoint).reconnect(token)).rejects.toThrow();
      },
    };
    type Exit = keyof typeof exits;
    const exitNames = Object.keys(exits) as Exit[];

    it.each(exitNames)('savunan %s: baskın sürer, ödenir, saldıran raporunu alır', async (exit) => {
      const { attacker, defender, defenderId } = await finishBattle(RAID_IMPATIENT_ROOM);
      await untilStart(attacker);
      await exits[exit](attacker, defender, signToken(defenderId));
      expect(attacker.state().phase).toBe('raid');
      attacker.room.send(ClientMessage.RaidSubmit, { commands });
      await untilReports(attacker);
      const { result } = runRaid(raidBalance, attacker.raidStarts[0]!, commands);
      expect(settled).toEqual([{ matchId: 'match-1', result }]);
      expect(saved[0]!.rewards).toEqual(expectedRewards(attacker.results[0]!.result));
      expect(attacker.reports[0]).toMatchObject({
        raid: result,
        earned: sumResources(battleWin, loot, conquestBonus),
        defenderLoss: fromDefender,
      });
    });

    it.skipIf(!testDatabaseUrl).each(['bağlı kalır', ...exitNames] as const)(
      'Postgres: savunan %s; ödül, ganimet ve kayıp bakiyelere yazılır',
      async (exit) => {
        const store = createPlayerStore(db!, balance);
        const guest = async () =>
          (await store.findOrCreateGuest({ deviceId: `test-${randomUUID()}`, name: 'Baskın' })).id;
        const ids = [await guest(), await guest()] as const;
        const start = { gold: 5000, wood: 3000 };
        try {
          await db!.player.updateMany({ where: { id: { in: [...ids] } }, data: start });
          const a = await create({ token: signToken(ids[0]) }, RAID_DB_ROOM);
          const b = await join(a.room.roomId, ids[1]);
          await Promise.all([untilPhase(a, 'placement'), untilPhase(b, 'placement')]);
          for (const p of [a, b]) p.room.send(ClientMessage.Ready, {});
          await until(() => expect(a.results).toHaveLength(1));
          const { winner } = a.results[0]!.result;
          const [attacker, defender] = winner === 0 ? [a, b] : [b, a];
          const [attackerId, defenderId] = winner === 0 ? ids : [ids[1], ids[0]];
          await untilStart(attacker);
          // Yeni oda sahte depolu ROOM_NAME'dir; oradaki oyuncu kimliği önemsizdir.
          if (exit !== 'bağlı kalır') await exits[exit](attacker, defender, signToken('p1'));
          attacker.room.send(ClientMessage.RaidSubmit, { commands });
          await untilReports(attacker);

          const { result } = runRaid(raidBalance, attacker.raidStarts[0]!, commands);
          const paid = raidTransfers(
            result,
            sumResources(start, battleWin),
            sumResources(start, battleLoss),
            balance,
          );
          expect(paid.fromDefender.gold + paid.fromDefender.wood).toBeGreaterThan(0);
          expect(await store.getProfile(attackerId)).toMatchObject(paid.after.attacker);
          expect(await store.getProfile(defenderId)).toMatchObject(paid.after.defender);
          const match = await db!.match.findFirstOrThrow({ where: { player0Id: ids[0] } });
          expect(match.raidSettledAt).not.toBeNull();
          expect(match.raidResult).toEqual(result);
          if (exit === 'bağlı kalır') {
            await untilReports(defender);
            expect(defender.reports[0]).toMatchObject({
              raid: result,
              earned: battleLoss,
              defenderLoss: paid.fromDefender,
            });
          }
        } finally {
          await db!.match.deleteMany({ where: { player0Id: ids[0] } });
          await db!.player.deleteMany({ where: { id: { in: [...ids] } } });
        }
      },
    );

    it.each(['baskın', 'maç'])('%s kaydı yazılamazsa rapor ganimet göstermez', async (which) => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      if (which === 'baskın') failSettle = true;
      else failSave = true;
      const { attacker } = await finishBattle();
      await untilStart(attacker);
      attacker.room.send(ClientMessage.RaidSubmit, { commands });
      await untilReports(attacker);
      expect(settled).toEqual([]);
      expect(attacker.reports[0]).toMatchObject({
        earned: which === 'baskın' ? battleWin : NO_RESOURCES,
        defenderLoss: NO_RESOURCES,
        conquestBonus: null,
      });
    });

    it('rakibin köyü okunamazsa beklemeden sonuca geçilir', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      failVillage = true;
      const { attacker } = await finishBattle();
      await untilReports(attacker);
      expect(attacker.raidStarts).toEqual([]);
      expect(attacker.reports[0]).toMatchObject({ raid: null, earned: battleWin });
      expect(log).toHaveBeenCalledOnce();
    });
  });

  it('olay olmayan savaşta battleEvents gelmez; kayıt hatası maçı durdurmaz', async () => {
    failSave = true;
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { a, b } = await startMatch();
    a.room.send(ClientMessage.Ready, {});
    b.room.send(ClientMessage.Ready, {});
    await untilPhase(a, 'result');
    expect(a.results).toHaveLength(1);
    expect(a.batches).toEqual([]);
    // Ödül yazılamadı: rapor kazanç göstermez.
    await until(() => expect(a.reports).toHaveLength(1));
    expect(a.reports[0]!.earned).toEqual(NO_RESOURCES);
    expect(log).toHaveBeenCalledOnce();
  });

  it('yayında aynı oyuncu ikinci koltuğu alamaz, geliştirmede alabilir', async () => {
    config.isProduction = true;
    const a = await create();
    await expect(join(a.room.roomId, 'p0')).rejects.toThrow('ikinci kez');
    expect(a.state().phase).toBe('waiting');
    const b = await join(a.room.roomId, 'p1');
    await until(() => expect(b.state().players.size).toBe(2));

    config.isProduction = false;
    const c = await create();
    await join(c.room.roomId, 'p0');
    await until(() =>
      expect([...c.state().players.values()].map((p) => p.team).sort()).toEqual([0, 1]),
    );
  });

  describe('hızlı maç', () => {
    const quick = async (playerId: string, roomName: string = ROOM_NAME) =>
      track(
        await new Client(endpoint).joinOrCreate(roomName, options(playerId, { mode: QUICK_MODE })),
      );

    it('aynı anda arayan iki oyuncu eşleşir, maç başlar; üçüncü yeni oda açar', async () => {
      const [a, b] = await Promise.all([quick('p0'), quick('p1')]);
      expect(b.room.roomId).toBe(a.room.roomId);
      await Promise.all([untilPhase(a, 'placement'), untilPhase(b, 'placement')]);
      expect([...a.state().players.values()].map((p) => p.team).sort()).toEqual([0, 1]);

      const c = await quick('p2');
      expect(c.room.roomId).not.toBe(a.room.roomId);
    });

    it('kodlu odayla karışmaz: ikisi de yalnız kendi türüyle eşleşir', async () => {
      const coded = await create();
      const searching = await quick('p1');
      expect(searching.room.roomId).not.toBe(coded.room.roomId);
      // Hızlı oda beklerken açılan kodlu oda da ayrıdır.
      const other = await create({ token: signToken('p2') });
      expect(other.room.roomId).not.toBe(searching.room.roomId);
      await join(coded.room.roomId, 'p2');
      await untilPhase(coded, 'intro');
      expect(searching.state().phase).toBe('waiting');
    });

    it('rakip gelmezse bildirilir ve oda kapanır', async () => {
      const a = await quick('p0', QUICK_IMPATIENT_ROOM);
      const left = vi.fn();
      a.room.onLeave(left);
      expect(a.errors).toEqual([]);
      await until(() => expect(left).toHaveBeenCalled());
      expect(a.errors).toEqual(['noOpponent']);
      await until(() => expect(matchMaker.stats.local.roomCount).toBe(0));
    });

    it('rakip gelince bekleme süresi işlemez', async () => {
      const a = await quick('p0', QUICK_IMPATIENT_ROOM);
      const b = await quick('p1', QUICK_IMPATIENT_ROOM);
      // Tanıtım + yerleşim bekleme süresinden uzundur.
      await untilPhase(a, 'result');
      expect([...a.errors, ...b.errors]).toEqual([]);
    });

    it('kodlu oda süresiz bekler', async () => {
      const a = await create({}, QUICK_IMPATIENT_ROOM);
      await new Promise((resolve) => setTimeout(resolve, QUICK_WAIT_SECONDS * 1000 * 2));
      expect(a.errors).toEqual([]);
      await join(a.room.roomId);
      await untilPhase(a, 'intro');
    });

    it('vazgeçenin veya kopanın odasına düşülmez; dönen yeniden eşleşebilir', async () => {
      const cancelled = await quick('p0');
      await cancelled.room.leave();
      const a = await quick('p0');
      expect(a.room.roomId).not.toBe(cancelled.room.roomId);

      const token = a.room.reconnectionToken;
      a.room.connection.close();
      await until(() => expect(matchMaker.getLocalRoomById(a.room.roomId).clients).toHaveLength(0));
      const b = await quick('p1');
      expect(b.room.roomId).not.toBe(a.room.roomId);
      await b.room.leave();

      const back = track(await new Client(endpoint).reconnect(token));
      const c = await quick('p2');
      expect(c.room.roomId).toBe(back.room.roomId);
      await untilPhase(back, 'intro');
    });
  });

  describe('bağlantı kopması', () => {
    const startBattle = async (roomName = BATTLE_ROOM) => {
      const { a, b } = await startMatch(roomName);
      a.room.send(ClientMessage.Ready, {});
      b.room.send(ClientMessage.Ready, {});
      await Promise.all(
        [a, b].map((p) => until(() => expect(p.state().battleTick).toBeGreaterThan(0))),
      );
      return { a, b };
    };
    /** İstemci isteği olmadan bağlantıyı keser; dönüş anahtarını verir. */
    const drop = (p: Tracked) => {
      const token = p.room.reconnectionToken;
      void p.room.leave(false);
      return token;
    };
    const reconnect = async (token: string) => track(await new Client(endpoint).reconnect(token));
    const connected = (viewer: Tracked, p: Tracked) =>
      viewer.state().players.get(p.room.sessionId)?.connected;
    const untilResult = (p: Tracked) =>
      vi.waitFor(() => expect(p.results).toHaveLength(1), { timeout: 20_000, interval: 10 });
    const meteors = (p: Tracked) =>
      p.batches.flatMap((x) => x.events).filter((e) => e.type === 'meteor');

    it('savaş sürer; dönen oyuncu güncel durumu alır, kaçırdığı olayları almaz', async () => {
      const { a, b } = await startBattle();
      const token = drop(a);
      await until(() => expect(connected(b, a)).toBe(false));
      const droppedAt = b.state().battleTick;
      // Cast ve impact, a kopukken gerçekleşir.
      b.room.send(ClientMessage.Ability, { abilityId: 'meteor', x: CX, y: FRONT0 + 3 });
      await until(() => expect(meteors(b)).toHaveLength(2));

      const back = await reconnect(token);
      expect(back.room.sessionId).toBe(a.room.sessionId);
      await until(() => expect(back.state().battleTick).toBeGreaterThan(droppedAt));
      const returnedAt = back.state().battleTick;
      expect(back.state().phase).toBe('battle');
      expect(back.state().units.size).toBe(b.state().units.size);
      await until(() => expect(connected(b, a)).toBe(true));

      // Aynı takımla oynamaya devam eder.
      back.room.send(ClientMessage.Ability, { abilityId: 'meteor', x: CX, y: FRONT1 - 3 });
      await until(() => expect(meteors(b)).toHaveLength(3));
      expect(meteors(b)[2]).toMatchObject({ phase: 'cast', team: 0 });

      await Promise.all([untilResult(back), untilResult(b)]);
      expect(back.results[0]!.result).toEqual(b.results[0]!.result);
      expect(meteors(back).every((e) => e.team === 0)).toBe(true);
      // Dönüş anındaki yayın en fazla iki tick taşır; daha eskisi gelmez.
      for (const event of back.batches.flatMap((x) => x.events)) {
        expect(event.tick).toBeGreaterThan(returnedAt - 2);
      }
      expect(saved).toHaveLength(1);
    }, 30_000);

    it('süre dolunca dönülemez; savaş diğer oyuncuyla sonuna kadar sürer', async () => {
      const { a, b } = await startBattle(IMPATIENT_ROOM);
      const token = drop(a);
      await until(() => expect(connected(b, a)).toBe(false));
      await new Promise((resolve) => setTimeout(resolve, RECONNECT_SECONDS * 1000 + 100));
      await expect(reconnect(token)).rejects.toThrow();
      expect(b.state().phase).toBe('battle');

      await untilResult(b);
      expect(connected(b, a)).toBe(false);
      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({
        playerIds: ['p0', 'p1'],
        result: b.results[0]!.result,
        // Dönemese de kopan oyuncu ödülünü alır.
        rewards: expectedRewards(b.results[0]!.result),
      });
    }, 30_000);

    /** Komutsuz, varsayılan yerleşimli savaşın sim'deki sonucu. */
    const expectedResult = () => {
      const slots = squad.map((championId) => ({
        championId,
        level: championId === 'barbar' ? 2 : 1,
      }));
      const setup = { squad: slots, placements: [] };
      const arenaId = Object.keys(balance.arenas)[0]!;
      return runBattle(battleBalance, {
        seed: saved[0]!.seed,
        arenaId,
        players: [setup, setup],
      }).result;
    };
    const expectClosed = async (code: string, token: string) => {
      await until(() => expect(matchMaker.stats.local.roomCount).toBe(0));
      await expect(join(code)).rejects.toThrow();
      await expect(reconnect(token)).rejects.toThrow();
    };

    it('ikisi de kopunca savaş beklemeden biter, kaydedilir ve oda kapanır', async () => {
      const { a, b } = await startBattle();
      const startedAt = Date.now();
      const token = drop(a);
      await until(() => expect(connected(b, a)).toBe(false));
      drop(b);
      await until(() => expect(saved).toHaveLength(1));
      const elapsed = Date.now() - startedAt;

      const { playerIds, result } = saved[0]!;
      expect(playerIds).toEqual(['p0', 'p1']);
      expect(saved[0]!.rewards).toEqual(expectedRewards(result));
      expect(result).toEqual(expectedResult());
      // Gerçek zamanda oynansaydı en az endTick * 50 ms sürerdi.
      expect(elapsed).toBeLessThan((result.endTick * 1000) / 20 / 2);
      await expectClosed(a.room.roomId, token);
      expect(saved).toHaveLength(1);
    });

    it('biri çıkıp diğeri koparsa da savaş kaydedilir; yalnızca çıkan ödül almaz', async () => {
      const { a, b } = await startBattle();
      await a.room.leave();
      const token = drop(b);
      await until(() => expect(saved).toHaveLength(1));
      const { result, rewards } = saved[0]!;
      expect(rewards).toEqual([NO_RESOURCES, expectedRewards(result)[1]]);
      await expectClosed(a.room.roomId, token);
    });

    it('yerleşimde ikisi de koparsa savaş başlar başlamaz sonuçlanır', async () => {
      const { a, b } = await startMatch(BATTLE_ROOM);
      const token = drop(a);
      drop(b);
      await until(() => expect(saved).toHaveLength(1));
      expect(saved[0]!.result).toEqual(expectedResult());
      await expectClosed(a.room.roomId, token);
    });

    it('kopukken biten savaşın sonucu dönünce bir kez gelir', async () => {
      const { a, b } = await startMatch();
      a.room.send(ClientMessage.Ready, {});
      b.room.send(ClientMessage.Ready, {});
      await untilPhase(b, 'battle');
      const token = drop(a);
      await untilResult(b);
      const back = await reconnect(token);
      await untilResult(back);
      expect(back.results[0]!.result).toEqual(b.results[0]!.result);
      await untilPhase(back, 'result');
      expect(back.results).toHaveLength(1);
      expect(back.transitions).toEqual(b.transitions);
      expect(back.transitions).toHaveLength(1);
      expect(back.state().winner).toBe(b.results[0]!.result.winner);
    });

    it('kopukken gelen rapor dönünce bir kez gelir', async () => {
      const { a, b } = await startMatch();
      a.room.send(ClientMessage.Ready, {});
      b.room.send(ClientMessage.Ready, {});
      await untilPhase(b, 'raid');
      const token = drop(a);
      await until(() => expect(b.reports).toHaveLength(1));
      const back = await reconnect(token);
      await until(() => expect(back.reports).toHaveLength(1));
      expect(back.reports[0]!.earned).toEqual(expectedRewards(b.results[0]!.result)[0]);
    });

    it('oda kurucusu beklerken kopup dönebilir; süresi dolarsa oda kapanır', async () => {
      const a = await create({}, IMPATIENT_ROOM);
      const back = await reconnect(drop(a));
      expect(back.room.roomId).toBe(a.room.roomId);
      const b = await join(a.room.roomId);
      await until(() =>
        expect([...b.state().players.values()].map((p) => [p.team, p.connected])).toEqual([
          [0, true],
          [1, true],
        ]),
      );

      const lonely = await create({}, IMPATIENT_ROOM);
      drop(lonely);
      await until(() => expect(matchMaker.stats.local.roomCount).toBe(1));
      await expect(join(lonely.room.roomId)).rejects.toThrow();
      expect(saved).toEqual([]);
    });
  });
});
