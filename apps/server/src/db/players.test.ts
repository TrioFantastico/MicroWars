import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { balance, createDefaultVillage } from '@microwars/shared';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { signToken } from '../auth/token.js';
import { config } from '../config.js';
import { registerHttpRoutes } from '../http.js';
import { legacyDefenses, migratedDefenses, noHavanBalance } from '../noHavan.fixture.js';
import { createDb, type Db } from './client.js';
import { createPlayerStore, type PlayerStore } from './players.js';

// Gerçek Postgres ister; yalnızca TEST_DATABASE_URL verilince çalışır.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('PlayerStore (Postgres)', () => {
  const deviceId = `test-${randomUUID()}`;
  let db: Db;
  let store: PlayerStore;

  beforeAll(() => {
    db = createDb(url);
    store = createPlayerStore(db, balance);
  });

  afterAll(async () => {
    await db.player.deleteMany({ where: { deviceId: { startsWith: deviceId } } });
    await db.$disconnect();
  });

  it('eşzamanlı ilk girişler tek oyuncu oluşturur', async () => {
    const players = await Promise.all(
      Array.from({ length: 5 }, () => store.findOrCreateGuest({ deviceId, name: 'Test' })),
    );
    expect(new Set(players.map((p) => p.id)).size).toBe(1);
    expect(await db.player.count({ where: { deviceId } })).toBe(1);
  });

  it('profil ve varsayılan köy okunur', async () => {
    const player = await store.findOrCreateGuest({ deviceId, name: 'Başka ad' });
    expect(player.name).toBe('Test');
    expect(await store.findGuest(deviceId)).toEqual(player);
    expect(player.gold).toBe(balance.economy.startingGold);
    expect(player.champions.map((c) => c.championId)).toEqual(['barbar', 'goblin', 'okcu']);
    expect(await store.getProfile(player.id)).toEqual(player);
    expect(await store.getVillage(player.id)).toEqual(createDefaultVillage(balance));
  });

  it('olmayan oyuncu için null döner', async () => {
    expect(await store.findGuest(`${deviceId}-yok`)).toBeNull();
    expect(await store.getProfile(randomUUID())).toBeNull();
    expect(await store.getVillage(randomUUID())).toBeNull();
    expect(await store.saveDefenses(randomUUID(), [])).toBeNull();
    expect(await store.upgradeDefense(randomUUID(), 'havan')).toEqual({
      ok: false,
      error: 'playerNotFound',
    });
    expect(await store.unlockChampion(randomUUID(), 'dev')).toEqual({
      ok: false,
      error: 'playerNotFound',
    });
  });

  describe('köy', () => {
    const { defaultDefenses } = balance.village;
    const at = (x: number, y: number, level?: number) =>
      defaultDefenses.map((d) => ({ ...d, level, ...(d.id === 'okcu_kulesi_1' ? { x, y } : {}) }));
    const stored = (playerId: string) =>
      db.village.findUniqueOrThrow({ where: { playerId }, omit: { updatedAt: true } });
    let id: string;

    beforeEach(async () => {
      ({ id } = await store.findOrCreateGuest({
        deviceId: `${deviceId}-${randomUUID()}`,
        name: 'Köy',
      }));
    });

    it('taşınan savunmalar kayıttaki seviyeleriyle saklanır', async () => {
      await db.village.update({ where: { playerId: id }, data: { defenses: at(17, 7, 2) } });
      const saved = await store.saveDefenses(id, at(25, 5));
      expect(saved).toMatchObject({ ok: true });
      expect((await stored(id)).defenses).toEqual(at(25, 5, 2));
      expect(await store.getVillage(id)).toEqual(saved?.ok && saved.value);
    });

    it('geçersiz yerleşim kaydı değiştirmez', async () => {
      const before = await stored(id);
      expect(await store.saveDefenses(id, at(22, 10))).toMatchObject({ ok: false });
      expect(await stored(id)).toEqual(before);
    });

    it('geçersiz kalan kayıt okunurken konumlar sıfırlanır, seviyeler korunarak kaydedilir', async () => {
      const fresh = await stored(id);
      // Eski varsayılan kule konumu: altın madeniyle çakışıyor.
      await db.village.update({ where: { playerId: id }, data: { defenses: at(16, 7, 2) } });
      const village = await store.getVillage(id);
      expect(village?.structures).toEqual([...balance.village.buildings, ...at(17, 7, 2)]);
      expect(await stored(id)).toEqual({ ...fresh, defenses: at(17, 7, 2) });
    });

    it('geçersiz kayıt üzerine yerleşim kaydedilebilir', async () => {
      await db.village.update({ where: { playerId: id }, data: { defenses: at(16, 7, 1) } });
      expect(await store.saveDefenses(id, at(25, 5))).toMatchObject({ ok: true });
      expect((await stored(id)).defenses).toEqual(at(25, 5, 1));
    });

    it('geçersiz kayıtta eşzamanlı okuma, yeni yerleşimi ezmez', async () => {
      await db.village.update({ where: { playerId: id }, data: { defenses: at(16, 7, 1) } });
      await Promise.all([
        ...Array.from({ length: 4 }, () => store.getVillage(id)),
        store.saveDefenses(id, at(25, 5)),
        ...Array.from({ length: 4 }, () => store.getVillage(id)),
      ]);
      expect((await stored(id)).defenses).toEqual(at(25, 5, 1));
    });
  });

  describe('upgradeDefense', () => {
    const { maxLevel, defense } = balance.upgrades;
    const [first, second] = balance.village.defaultDefenses;
    const cost = (level: number) => defense.costByLevel[String(level)]!;
    const allLevels = cost(2) + cost(3);
    const playerWithWood = async (wood: number) => {
      const { id } = await store.findOrCreateGuest({
        deviceId: `${deviceId}-${randomUUID()}`,
        name: 'Yükseltme',
      });
      await db.player.update({ where: { id }, data: { wood } });
      return id;
    };
    const levelOf = async (id: string, structureId: string) =>
      (await store.getVillage(id))!.structures.find((s) => s.id === structureId)!.level ?? 1;
    const woodOf = async (id: string) => (await store.getProfile(id))!.wood;

    it('tam yeten odunla yükseltir, bedeli düşer, konumlar değişmez', async () => {
      const id = await playerWithWood(cost(2));
      const before = (await store.getVillage(id))!;
      const result = await store.upgradeDefense(id, first!.id);
      expect(result).toMatchObject({ ok: true, player: { id, wood: 0 } });
      const village = await store.getVillage(id);
      expect(village).toEqual(result.ok && result.village);
      expect(village!.structures).toEqual(
        before.structures.map((s) => (s.id === first!.id ? { ...s, level: 2 } : s)),
      );
    });

    it('odun yetmezse hiçbir şey değişmez', async () => {
      const id = await playerWithWood(cost(2) - 1);
      expect(await store.upgradeDefense(id, first!.id)).toEqual({
        ok: false,
        error: 'insufficientWood',
      });
      expect(await woodOf(id)).toBe(cost(2) - 1);
      expect(await levelOf(id, first!.id)).toBe(1);
    });

    it('bina veya bilinmeyen yapı odun düşürmez', async () => {
      const id = await playerWithWood(allLevels);
      for (const structureId of [balance.village.buildings[0]!.id, 'yok']) {
        expect(await store.upgradeDefense(id, structureId)).toEqual({
          ok: false,
          error: 'unknownDefense',
        });
      }
      expect(await woodOf(id)).toBe(allLevels);
    });

    it('eşzamanlı istekler azami seviyede durur, her seviye bir kez ödenir', async () => {
      const id = await playerWithWood(allLevels * 2);
      const results = await Promise.all(
        Array.from({ length: 5 }, () => store.upgradeDefense(id, first!.id)),
      );
      expect(results.filter((r) => r.ok)).toHaveLength(maxLevel - 1);
      expect(results.filter((r) => !r.ok && r.error === 'maxLevel')).toHaveLength(6 - maxLevel);
      expect(await levelOf(id, first!.id)).toBe(maxLevel);
      expect(await woodOf(id)).toBe(allLevels);
    });

    it('eşzamanlı farklı savunmalar bakiyeyi aşamaz', async () => {
      const id = await playerWithWood(cost(2));
      const results = await Promise.all([
        store.upgradeDefense(id, first!.id),
        store.upgradeDefense(id, second!.id),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(await woodOf(id)).toBe(0);
      expect((await levelOf(id, first!.id)) + (await levelOf(id, second!.id))).toBe(3);
    });
  });

  describe('havan kaldırıldı (maxDefenses 0): eski kayıt, HTTP üzerinden', () => {
    let server: ReturnType<ReturnType<typeof express>['listen']>;
    let id: string;

    beforeAll(async () => {
      config.sessionSecret = 'test-secret';
      const app = express();
      registerHttpRoutes(app, createPlayerStore(db, noHavanBalance));
      await new Promise<void>((resolve) => {
        server = app.listen(0, () => resolve());
      });
    });

    afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

    beforeEach(async () => {
      ({ id } = await store.findOrCreateGuest({
        deviceId: `${deviceId}-${randomUUID()}`,
        name: 'Havan',
      }));
      await db.village.update({ where: { playerId: id }, data: { defenses: legacyDefenses } });
      await db.player.update({ where: { id }, data: { wood: 10_000 } });
    });

    const request = async (method: string, path: string, body?: object) => {
      const { port } = server.address() as AddressInfo;
      const res = await fetch(`http://127.0.0.1:${port}${path}`, {
        method,
        headers: { 'content-type': 'application/json', authorization: `Bearer ${signToken(id)}` },
        body: body && JSON.stringify(body),
      });
      return { status: res.status, body: (await res.json()) as unknown };
    };
    const storedDefenses = async () =>
      (await db.village.findUniqueOrThrow({ where: { playerId: id } })).defenses;

    it('GET /me ve GET /me/village 200; köy seviyeler korunarak yeni varsayılana geçer', async () => {
      expect((await request('GET', '/me')).status).toBe(200);
      const village = await request('GET', '/me/village');
      expect(village).toMatchObject({
        status: 200,
        body: { structures: [...balance.village.buildings, ...migratedDefenses] },
      });
      expect(await storedDefenses()).toEqual(migratedDefenses);
    });

    it('PUT /me/village: havanlı liste 400, yeni liste 200', async () => {
      expect(await request('PUT', '/me/village', { defenses: legacyDefenses })).toEqual({
        status: 400,
        body: {
          error: { code: 'invalidVillage', message: 'havan oyundan kaldırıldı, köye konamaz' },
        },
      });
      const moved = migratedDefenses.map((d) => (d.type === 'barikat' ? { ...d, y: 12 } : d));
      expect((await request('PUT', '/me/village', { defenses: moved })).status).toBe(200);
      expect(await storedDefenses()).toEqual(moved);
    });

    it('POST /me/village/upgrade havan için 400, odun düşmez', async () => {
      expect(
        await request('POST', '/me/village/upgrade', { structureId: 'havan_1' }),
      ).toMatchObject({ status: 400, body: { error: { code: 'unknownDefense' } } });
      expect((await store.getProfile(id))!.wood).toBe(10_000);
    });
  });

  describe('unlockChampion', () => {
    const devCost = balance.champions.dev!.unlockCost;
    const buyucuCost = balance.champions.buyucu!.unlockCost;
    let count = 0;
    const playerWithGold = async (gold: number) => {
      const { id } = await store.findOrCreateGuest({
        deviceId: `${deviceId}-${count++}`,
        name: 'Kilit',
      });
      await db.player.update({ where: { id }, data: { gold } });
      return id;
    };
    const owned = async (id: string) =>
      (await store.getProfile(id))!.champions.map((c) => c.championId);

    it('tam yeten altınla açar ve bedeli düşer', async () => {
      const id = await playerWithGold(devCost);
      const result = await store.unlockChampion(id, 'dev');
      expect(result).toMatchObject({ ok: true, player: { id, gold: 0 } });
      expect(await store.getProfile(id)).toEqual(result.ok && result.player);
      expect((await store.getProfile(id))!.champions).toContainEqual({
        championId: 'dev',
        level: 1,
      });
    });

    it('altın yetmezse hiçbir şey değişmez', async () => {
      const id = await playerWithGold(devCost - 1);
      expect(await store.unlockChampion(id, 'dev')).toEqual({
        ok: false,
        error: 'insufficientGold',
      });
      expect((await store.getProfile(id))!.gold).toBe(devCost - 1);
      expect(await owned(id)).not.toContain('dev');
    });

    it('açık veya bilinmeyen şampiyon altın düşürmez', async () => {
      const id = await playerWithGold(devCost);
      expect(await store.unlockChampion(id, 'barbar')).toMatchObject({ error: 'alreadyUnlocked' });
      for (const unknown of ['yok', 'toString']) {
        expect(await store.unlockChampion(id, unknown)).toMatchObject({ error: 'unknownChampion' });
      }
      expect((await store.getProfile(id))!.gold).toBe(devCost);
    });

    it('eşzamanlı aynı istekler bir kez öder', async () => {
      const id = await playerWithGold(devCost * 5);
      const results = await Promise.all(
        Array.from({ length: 5 }, () => store.unlockChampion(id, 'dev')),
      );
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect((await store.getProfile(id))!.gold).toBe(devCost * 4);
    });

    it('eşzamanlı farklı şampiyonlar bakiyeyi aşamaz', async () => {
      const gold = Math.max(devCost, buyucuCost);
      const id = await playerWithGold(gold);
      const results = await Promise.all([
        store.unlockChampion(id, 'dev'),
        store.unlockChampion(id, 'buyucu'),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      const spent = (await owned(id)).includes('dev') ? devCost : buyucuCost;
      expect((await store.getProfile(id))!.gold).toBe(gold - spent);
    });
  });
});
