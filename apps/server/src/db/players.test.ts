import { randomUUID } from 'node:crypto';
import { balance, createDefaultVillage } from '@microwars/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from './client.js';
import { createPlayerStore, type PlayerStore } from './players.js';

// Gerçek Postgres ister; CI'da veritabanı olmadığı için yalnızca TEST_DATABASE_URL verilince çalışır.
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
    expect(player.gold).toBe(balance.economy.startingGold);
    expect(player.champions.map((c) => c.championId)).toEqual(['barbar', 'goblin', 'okcu']);
    expect(await store.getProfile(player.id)).toEqual(player);
    expect(await store.getVillage(player.id)).toEqual(createDefaultVillage(balance));
  });

  it('olmayan oyuncu için null döner', async () => {
    expect(await store.getProfile(randomUUID())).toBeNull();
    expect(await store.getVillage(randomUUID())).toBeNull();
    expect(await store.unlockChampion(randomUUID(), 'dev')).toEqual({
      ok: false,
      error: 'playerNotFound',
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
