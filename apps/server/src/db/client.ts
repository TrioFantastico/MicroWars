import { PrismaPg } from '@prisma/adapter-pg';
import { config } from '../config.js';
import { PrismaClient } from '../generated/prisma/client.js';

export type Db = PrismaClient;

export function createDb(databaseUrl: string = config.databaseUrl): Db {
  if (!databaseUrl) throw new Error('DATABASE_URL tanımlı değil (.env.example dosyasına bak)');
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
}
