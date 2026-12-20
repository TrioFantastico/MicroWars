import type { AddressInfo } from 'node:net';
import { balance, createDefaultVillage, type VillageLayout } from '@microwars/shared';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { signToken } from './auth/token.js';
import { config } from './config.js';
import { newPlayerData } from './db/newPlayer.js';
import type { PlayerProfile, PlayerStore, UnlockResult, UpgradeResult } from './db/players.js';
import { registerHttpRoutes } from './http.js';
import { moveDefenses } from './village.js';

/** Bellek içi depo; gerçek Postgres deposu db/players.test.ts'te sınanır. */
function createMemoryStore(
  players: Map<string, PlayerProfile>,
  unlockChampion: PlayerStore['unlockChampion'],
  upgradeDefense: PlayerStore['upgradeDefense'],
): PlayerStore {
  const byId = (id: string) => [...players.values()].find((p) => p.id === id) ?? null;
  return {
    async findOrCreateGuest(input) {
      const existing = players.get(input.deviceId);
      if (existing) return existing;
      const { name, gold, champions } = newPlayerData(input, balance);
      const player: PlayerProfile = {
        id: `player-${players.size + 1}`,
        name,
        gold,
        wood: 0,
        champions: champions.create,
      };
      players.set(input.deviceId, player);
      return player;
    },
    getProfile: async (id) => byId(id),
    getVillage: async (id) => (byId(id) ? createDefaultVillage(balance) : null),
    saveDefenses: async (id, defenses) =>
      byId(id) ? moveDefenses(createDefaultVillage(balance), defenses, balance) : null,
    unlockChampion,
    upgradeDefense,
  };
}

describe('HTTP', () => {
  const players = new Map<string, PlayerProfile>();
  const unlockChampion = vi.fn<PlayerStore['unlockChampion']>();
  const upgradeDefense = vi.fn<PlayerStore['upgradeDefense']>();
  let server: ReturnType<ReturnType<typeof express>['listen']>;
  let baseUrl: string;

  beforeAll(async () => {
    config.sessionSecret = 'test-secret';
    const app = express();
    registerHttpRoutes(app, createMemoryStore(players, unlockChampion, upgradeDefense));
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  beforeEach(() => {
    players.clear();
    unlockChampion.mockReset();
    upgradeDefense.mockReset();
  });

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
    expect(player).toMatchObject({
      name: 'Ayşe',
      gold: balance.economy.startingGold,
      wood: 0,
      unlockedChampions: ['barbar', 'okcu', 'goblin'],
    });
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

  describe('PUT /me/village', () => {
    const put = (body: string, authorization?: string) =>
      fetch(`${baseUrl}/me/village`, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          ...(authorization ? { authorization } : {}),
        },
        body,
      });
    const { defaultDefenses } = balance.village;

    it('geçerli yerleşimde güncel köyü döner', async () => {
      const { token } = await login({ deviceId: 'd1' });
      const defenses = defaultDefenses.map((d) => (d.type === 'barikat' ? { ...d, y: 12 } : d));
      const res = await put(JSON.stringify({ defenses }), `Bearer ${token}`);
      expect(res.status).toBe(200);
      const village = (await res.json()) as VillageLayout;
      expect(village.structures.find((s) => s.type === 'barikat')).toMatchObject({ y: 12 });
    });

    it('geçersiz yerleşimde 400 ve nedeni döner', async () => {
      const { token } = await login({ deviceId: 'd1' });
      const defenses = defaultDefenses.map((d) => (d.type === 'barikat' ? { ...d, x: 1 } : d));
      const res = await put(JSON.stringify({ defenses }), `Bearer ${token}`);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        error: {
          code: 'invalidVillage',
          message: expect.stringContaining('giriş şeridine') as string,
        },
      });
    });

    it.each(['{}', '{"defenses":null}', '[]', '{'])('400: gövde %s', async (body) => {
      const { token } = await login({ deviceId: 'd1' });
      const res = await put(body, `Bearer ${token}`);
      expect(res.status).toBe(400);
      expect(await res.json()).toHaveProperty('error.code');
    });

    it('token yoksa veya oyuncu silinmişse 401', async () => {
      const body = JSON.stringify({ defenses: defaultDefenses });
      expect((await put(body)).status).toBe(401);
      expect((await put(body, `Bearer ${signToken('silinmis')}`)).status).toBe(401);
    });
  });

  describe('POST /me/village/upgrade', () => {
    const upgrade = (body: string, authorization?: string) =>
      fetch(`${baseUrl}/me/village/upgrade`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(authorization ? { authorization } : {}),
        },
        body,
      });

    it('güncel profili ve köyü döner', async () => {
      const { token, player } = await login({ deviceId: 'd1' });
      const village = createDefaultVillage(balance);
      upgradeDefense.mockResolvedValue({ ok: true, player: { ...player, wood: 7 }, village });
      const res = await upgrade('{"structureId":"havan"}', `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ player: { ...player, wood: 7 }, village });
      expect(upgradeDefense).toHaveBeenCalledWith(player.id, 'havan');
    });

    it.each([
      ['unknownDefense', 400, 'unknownDefense'],
      ['insufficientWood', 400, 'insufficientWood'],
      ['maxLevel', 409, 'maxLevel'],
      ['playerNotFound', 401, 'unauthorized'],
    ] as const)('%s: %i', async (error, status, code) => {
      const { token } = await login({ deviceId: 'd1' });
      upgradeDefense.mockResolvedValue({ ok: false, error } satisfies UpgradeResult);
      const res = await upgrade('{"structureId":"havan"}', `Bearer ${token}`);
      expect(res.status).toBe(status);
      expect(await res.json()).toHaveProperty('error.code', code);
    });

    it('geçersiz gövde 400, geçersiz token 401; depoya ulaşmaz', async () => {
      const { token } = await login({ deviceId: 'd1' });
      for (const body of ['{}', '{"structureId":5}', '{']) {
        expect((await upgrade(body, `Bearer ${token}`)).status, body).toBe(400);
      }
      expect((await upgrade('{"structureId":"havan"}')).status).toBe(401);
      expect(upgradeDefense).not.toHaveBeenCalled();
    });
  });

  describe('/champions/unlock', () => {
    const unlock = (body: string, authorization?: string) =>
      fetch(`${baseUrl}/champions/unlock`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(authorization ? { authorization } : {}),
        },
        body,
      });

    it('açınca güncel profili döner', async () => {
      const { token, player } = await login({ deviceId: 'd1' });
      unlockChampion.mockResolvedValue({
        ok: true,
        player: {
          ...player,
          gold: 0,
          champions: [...player.champions, { championId: 'dev', level: 1 }],
        },
      });
      const res = await unlock('{"championId":"dev"}', `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        id: player.id,
        gold: 0,
        unlockedChampions: ['barbar', 'okcu', 'goblin', 'dev'],
      });
      expect(unlockChampion).toHaveBeenCalledWith(player.id, 'dev');
    });

    it.each([
      ['alreadyUnlocked', 409, 'alreadyUnlocked'],
      ['insufficientGold', 400, 'insufficientGold'],
      ['unknownChampion', 400, 'unknownChampion'],
      ['playerNotFound', 401, 'unauthorized'],
    ] as const)('%s: %i', async (error, status, code) => {
      const { token } = await login({ deviceId: 'd1' });
      unlockChampion.mockResolvedValue({ ok: false, error } satisfies UnlockResult);
      const res = await unlock('{"championId":"dev"}', `Bearer ${token}`);
      expect(res.status).toBe(status);
      expect(await res.json()).toHaveProperty('error.code', code);
    });

    it('geçersiz gövde 400, geçersiz token 401; depoya ulaşmaz', async () => {
      const { token } = await login({ deviceId: 'd1' });
      for (const body of ['{}', '{"championId":5}', '{']) {
        expect((await unlock(body, `Bearer ${token}`)).status, body).toBe(400);
      }
      expect((await unlock('{"championId":"dev"}')).status).toBe(401);
      expect((await unlock('{"championId":"dev"}', 'Bearer bozuk')).status).toBe(401);
      expect(unlockChampion).not.toHaveBeenCalled();
    });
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
