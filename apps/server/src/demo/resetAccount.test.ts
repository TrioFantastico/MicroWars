import { randomUUID } from 'node:crypto';
import { balance, createDefaultVillage } from '@microwars/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db/client.js';
import { splitVillage } from '../village.js';
import { parseArgs, resetDemoAccount } from './resetAccount.js';

describe('Sunum komutu', () => {
  it('yalnızca açık onayla yazar', () => {
    expect(parseArgs(['abc'])).toEqual({ playerId: 'abc', write: false });
    expect(parseArgs(['abc', '--yes'])).toEqual({ playerId: 'abc', write: true });
    expect(parseArgs(['--yes', 'abc'])).toEqual({ playerId: 'abc', write: true });
  });

  it.each(
    [[], ['--yes'], [' '], ['a', 'b'], ['a', '--force'], ['-y'], ['a', '--yes', '--yes']].map(
      (argv) => ({ argv }),
    ),
  )('geçersiz argümanları reddeder: $argv', ({ argv }) => {
    expect(() => parseArgs(argv)).toThrow();
  });
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('Sunum hesabı (Postgres)', () => {
  const prefix = `demo-test-${randomUUID()}`;
  const village = splitVillage(createDefaultVillage(balance).structures, balance);
  let db: Db;

  beforeAll(() => {
    db = createDb(url);
  });

  afterAll(async () => {
    try {
      await db.player.deleteMany({ where: { deviceId: { startsWith: prefix } } });
    } finally {
      await db.$disconnect();
    }
  });

  const createPlayer = (withVillage = true) =>
    db.player.create({
      data: {
        deviceId: `${prefix}-${randomUUID()}`,
        name: 'Deneme',
        gold: 42,
        wood: 17,
        champions: {
          create: [
            { championId: 'dev', level: 1 },
            { championId: 'barbar', level: 3 },
          ],
        },
        village: withVillage
          ? {
              create: {
                buildings: village.buildings,
                defenses: village.defenses.map((d) => ({ ...d, x: d.x + 1, level: 3 })),
              },
            }
          : undefined,
      },
    });

  const read = (id: string) =>
    db.player.findUniqueOrThrow({
      where: { id },
      include: { champions: { orderBy: { championId: 'asc' } }, village: true },
    });

  it('bakiyeyi, şampiyonları ve köyü sıfırlar, kimliği korur', async () => {
    const { id, name, deviceId } = await createPlayer();
    const result = await resetDemoAccount(db, balance, id, { write: true });
    expect(result?.before).toMatchObject({
      id,
      name,
      gold: 42,
      wood: 17,
      champions: [
        { championId: 'barbar', level: 3 },
        { championId: 'dev', level: 1 },
      ],
    });
    expect(result?.before).not.toHaveProperty('deviceId');
    const account = await read(id);
    expect(account).toMatchObject({ id, name, deviceId, gold: 2000, wood: 5000, village });
    expect(account.champions).toEqual(
      Object.keys(balance.champions)
        .filter((key) => balance.champions[key]?.unlockCost === 0)
        .sort()
        .map((championId) => ({ playerId: id, championId, level: 1 })),
    );
    expect(account).toMatchObject(result!.after);
  });

  it('önizleme sırasında hiçbir kaydı değiştirmez', async () => {
    const { id } = await createPlayer();
    const before = await read(id);
    const plan = await resetDemoAccount(db, balance, id, { write: false });
    expect(plan?.after).toMatchObject({ gold: 2000, wood: 5000, village });
    expect(await read(id)).toEqual(before);
  });

  it('başka oyuncuyu etkilemez', async () => {
    const { id } = await createPlayer();
    const other = await read((await createPlayer()).id);
    await resetDemoAccount(db, balance, id, { write: true });
    expect(await read(other.id)).toEqual(other);
  });

  it('olmayan oyuncuyu oluşturmaz', async () => {
    const id = randomUUID();
    expect(await resetDemoAccount(db, balance, id, { write: true })).toBeNull();
    expect(await db.player.findUnique({ where: { id } })).toBeNull();
  });

  it('eksik köyü yalnızca yazarken oluşturur', async () => {
    const { id } = await createPlayer(false);
    await resetDemoAccount(db, balance, id, { write: false });
    expect((await read(id)).village).toBeNull();
    const plan = await resetDemoAccount(db, balance, id, { write: true });
    expect(plan?.before.village).toBeNull();
    expect((await read(id)).village).toMatchObject(village);
  });
});
