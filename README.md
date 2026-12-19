# MicroWars

2.5D strateji oyunu: meydan savaşı + köy baskını. Web + Android, tek kod tabanı.

Proje tanımı ve kurallar: [PROJECT.md](PROJECT.md) · Görevler: [TASKS.md](TASKS.md) · Ekip kuralları: [CLAUDE.md](CLAUDE.md)

## Gereksinimler

- Node.js 24+
- pnpm 12 (`npm i -g pnpm` veya `corepack enable`)
- Docker (PostgreSQL için)

## Kurulum

```bash
pnpm install          # bağımlılıklar + git hook'ları (main'e push koruması)
cp .env.example .env
docker compose up -d  # PostgreSQL :5432, Adminer http://localhost:8080
pnpm dev              # client http://localhost:5173, server http://localhost:2567/health
```

## Komutlar

| Komut            | Açıklama                           |
| ---------------- | ---------------------------------- |
| `pnpm dev`       | client + server geliştirme modunda |
| `pnpm build`     | tüm paketleri derler               |
| `pnpm lint`      | ESLint + Prettier kontrolü         |
| `pnpm format`    | Prettier ile biçimlendirir         |
| `pnpm typecheck` | TypeScript kontrolü                |
| `pnpm test`      | Vitest testleri                    |

## Yapı

```
packages/shared   tipler, ağ protokolü, balance şeması + data/balance.json
packages/sim      deterministik simülasyon motoru
apps/client       Phaser + Vite
apps/server       Colyseus + Prisma
assets/           Blender kaynakları ve render script'leri
docs/handoff/     parça devir notları
```
