import { createServer, type AddressInfo } from 'node:net';
import { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { WebSocketTransport } from '@colyseus/ws-transport';
import {
  balance,
  ClientMessage,
  ROOM_NAME,
  ServerMessage,
  type Balance,
  type Placement,
  type ServerMessagePayloads,
} from '@microwars/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { signToken } from '../auth/token.js';
import { config } from '../config.js';
import type { PlayerProfile } from '../db/players.js';
import { createMatchRoom } from './MatchRoom.js';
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

const profiles = new Map<string, PlayerProfile>(
  ['p0', 'p1', 'p2'].map((id) => [
    id,
    { id, name: id, gold: 0, wood: 0, champions: [{ championId: 'barbar', level: 2 }] },
  ]),
);

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

describe('MatchRoom', () => {
  let server: Server;
  let endpoint: string;
  const open: Room[] = [];

  beforeAll(async () => {
    config.sessionSecret = 'test-secret';
    server = new Server({
      transport: new WebSocketTransport(),
      greet: false,
      gracefullyShutdown: false,
    });
    const players = { getProfile: async (id: string) => profiles.get(id) ?? null };
    server.define(ROOM_NAME, createMatchRoom({ players, balance: testBalance }));
    const port = await freePort();
    await server.listen(port);
    endpoint = `ws://localhost:${port}`;
  });

  afterEach(async () => {
    await Promise.all(open.splice(0).map((room) => room.leave().catch(() => undefined)));
  });

  afterAll(() => server.gracefullyShutdown(false));

  const options = (playerId: string, overrides: object = {}) => ({
    token: signToken(playerId),
    squad,
    ...overrides,
  });
  /** Odayı izler: durum + gelen hata ve rakip dizilimi mesajları. */
  const track = (room: Room) => {
    open.push(room);
    const errors: string[] = [];
    const reveals: ServerMessagePayloads['opponentPlacements'][] = [];
    room.onMessage(ServerMessage.Error, (m: ServerMessagePayloads['error']) => errors.push(m.code));
    room.onMessage(ServerMessage.OpponentPlacements, (m) => reveals.push(m));
    return { room, errors, reveals, state: () => room.state as unknown as MatchState };
  };
  const create = async (overrides?: object) =>
    track(await new Client(endpoint).create(ROOM_NAME, options('p0', overrides)));
  const join = async (code: string, playerId = 'p1', overrides?: object) =>
    track(await new Client(endpoint).joinById(code, options(playerId, overrides)));
  const until = (check: () => void) => vi.waitFor(check, { timeout: 5000, interval: 10 });
  type Tracked = Awaited<ReturnType<typeof create>>;
  const untilPhase = (p: Tracked, phase: string) =>
    until(() => expect(p.state().phase).toBe(phase));
  const startMatch = async () => {
    const a = await create();
    const b = await join(a.room.roomId);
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
    const placement: Placement = { slot: 0, x: 5, y: 20, count: 4 };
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
    const valid: Placement = { slot: 1, x: 3, y: 2, count: 10 };
    b.room.send(ClientMessage.Place, { placements: [valid] });
    // Takım 1 için takım 0'ın yarı alanı, boş gövde ve bilinmeyen mesaj.
    b.room.send(ClientMessage.Place, { placements: [{ ...valid, y: 20 }] });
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
});
