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
    await db.player.deleteMany({ where: { deviceId } });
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
    expect(player.champions).toHaveLength(Object.keys(balance.champions).length);
    expect(await store.getProfile(player.id)).toEqual(player);
    expect(await store.getVillage(player.id)).toEqual(createDefaultVillage(balance));
  });

  it('olmayan oyuncu için null döner', async () => {
    expect(await store.getProfile(randomUUID())).toBeNull();
    expect(await store.getVillage(randomUUID())).toBeNull();
  });
});
