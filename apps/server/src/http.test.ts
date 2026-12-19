import type { AddressInfo } from 'node:net';
import { balance, createDefaultVillage } from '@microwars/shared';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { signToken } from './auth/token.js';
import { config } from './config.js';
import { newPlayerData } from './db/newPlayer.js';
import type { PlayerProfile, PlayerStore } from './db/players.js';
import { registerHttpRoutes } from './http.js';

/** Bellek içi depo; gerçek Postgres deposu db/players.test.ts'te sınanır. */
function createMemoryStore(players: Map<string, PlayerProfile>): PlayerStore {
  const byId = (id: string) => [...players.values()].find((p) => p.id === id) ?? null;
  return {
    async findOrCreateGuest(input) {
      const existing = players.get(input.deviceId);
      if (existing) return existing;
      const player: PlayerProfile = {
        id: `player-${players.size + 1}`,
        name: input.name,
        gold: 0,
        wood: 0,
        champions: newPlayerData(input, balance).champions.create,
      };
      players.set(input.deviceId, player);
      return player;
    },
    getProfile: async (id) => byId(id),
    getVillage: async (id) => (byId(id) ? createDefaultVillage(balance) : null),
  };
}

describe('HTTP', () => {
  const players = new Map<string, PlayerProfile>();
  let server: ReturnType<ReturnType<typeof express>['listen']>;
  let baseUrl: string;

  beforeAll(async () => {
    config.sessionSecret = 'test-secret';
    const app = express();
    registerHttpRoutes(app, createMemoryStore(players));
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  beforeEach(() => players.clear());

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const postGuest = (body: string) =>
    fetch(`${baseUrl}/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
  const login = async (body: object) => {
    const res = await postGuest(JSON.stringify(body));
    expect(res.status).toBe(200);
    return (await res.json()) as { token: string; player: PlayerProfile };
  };
  const get = (path: string, authorization?: string) =>
    fetch(`${baseUrl}${path}`, { headers: authorization ? { authorization } : {} });

  it('/health ok döner', async () => {
    const res = await get('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('yeni cihaz oyuncu oluşturur', async () => {
    const { token, player } = await login({ deviceId: 'd1', name: ' Ayşe ' });
    expect(token).toEqual(expect.any(String));
    expect(player).toMatchObject({ name: 'Ayşe', gold: 0, wood: 0 });
    expect(player).not.toHaveProperty('deviceId');
    expect(players.size).toBe(1);
  });

  it('aynı cihaz aynı oyuncuyu döner', async () => {
    const first = await login({ deviceId: 'd1', name: 'Ayşe' });
    const second = await login({ deviceId: 'd1' });
    expect(second.player).toEqual(first.player);
    expect(players.size).toBe(1);
  });

  it('ad verilmezse misafir adı atanır', async () => {
    const { player } = await login({ deviceId: 'd1' });
    expect(player.name).toMatch(/^Misafir-\d{4}$/);
  });

  it.each([
    ['deviceId yok', '{}'],
    ['deviceId boş', '{"deviceId":"  "}'],
    ['deviceId metin değil', '{"deviceId":5}'],
    ['deviceId çok uzun', JSON.stringify({ deviceId: 'x'.repeat(129) })],
    ['ad boş', '{"deviceId":"d1","name":""}'],
    ['ad çok uzun', JSON.stringify({ deviceId: 'd1', name: 'x'.repeat(21) })],
    ['bozuk JSON', '{'],
  ])('400: %s', async (_label, body) => {
    const res = await postGuest(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toHaveProperty('error.code');
    expect(players.size).toBe(0);
  });

  it('token ile profil ve köy okunur', async () => {
    const { token, player } = await login({ deviceId: 'd1' });
    const me = await get('/me', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual(player);
    const village = await get('/me/village', `Bearer ${token}`);
    expect(village.status).toBe(200);
    expect(await village.json()).toEqual(createDefaultVillage(balance));
  });

  describe.each(['/me', '/me/village'])('%s 401', (path) => {
    it('token yok, bozuk veya Bearer değil', async () => {
      const { token } = await login({ deviceId: 'd1' });
      for (const header of [undefined, 'Bearer bozuk', `Bearer ${token}x`, `Basic ${token}`]) {
        expect((await get(path, header)).status, String(header)).toBe(401);
      }
    });

    it('süresi dolmuş token', async () => {
      const { player } = await login({ deviceId: 'd1' });
      expect((await get(path, `Bearer ${signToken(player.id, { now: 0 })}`)).status).toBe(401);
    });

    it('oyuncu artık yok', async () => {
      expect((await get(path, `Bearer ${signToken('silinmis')}`)).status).toBe(401);
    });
  });
});
