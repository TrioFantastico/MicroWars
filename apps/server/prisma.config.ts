import { defineConfig } from 'prisma/config';

try {
  process.loadEnvFile('../../.env');
} catch {
  // .env yoksa ortam değişkenleri kullanılır.
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx --conditions=source src/db/seed.ts',
  },
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
