# HANDOFF — Parça C: server (apps/server) + görsel pipeline

> Her 10 saatin son saatinde ve her görev sonunda güncellenir. Rotasyonda devralan kişi önce bunu okur.

**Son güncelleme:** 2026-12-20, Burak (C), PR 1 (DB)

## Bitenler

- Kurulum: Colyseus sunucusu, boş MatchRoom, /health, Prisma şeması (Player), docker-compose.
- DB: Player, OwnedChampion, Village, Match modelleri, `init` migration'ı, seed (3 oyuncu, varsayılan köy), `createDb()` ve `newPlayerData()` (`src/db`).

## Yarım kalanlar (dosya + nerede kaldı)

- (yok)

## Sıradaki 3 iş

1. Misafir girişi (cihaz kimliği → Player, imzalı token), `GET /me`, `GET /me/village`.
2. Oda kodu: 6 haneli kodla oda açma/katılma, kadro doğrulama (`packages/sim/src/validate.ts`), aşama döngüsü ve zamanlayıcılar.
3. `createEngine()` + sahte `BattleEngine` ile 20 tick/sn sunucu döngüsü, maç kaydı.

## Bilinen buglar

- (yok)

## Nasıl çalıştırılır ve test edilir

- `docker compose up -d` (Postgres + Adminer :8080)
- `pnpm --filter @microwars/server dev` → http://localhost:2567/health
- `pnpm --filter @microwars/server test` / `typecheck` / `build`
- Prisma: `db:migrate`, `db:seed`, `db:generate` (ilk kurulum: kökte `.env.example` → `.env`, sonra `db:migrate`, `db:seed`)

## Verilmiş kararlar ve nedenleri

- Colyseus 0.18 + `@colyseus/schema` 5 (`schema()` + `t` builder; dekoratör yok). Neden: TS ayarında dekoratör gerekmiyor.
- Prisma 7: `prisma.config.ts` + `prisma-client` generator, çıktı `src/generated/prisma` (git dışı). Bağlantı `@prisma/adapter-pg` ile, `src/db/client.ts`.
- Prisma 7'de `migrate dev` client üretmez. Client `postinstall`'da, ayrıca `db:migrate` sonunda üretilir; typecheck/test/build üretmez, paralel çalışabilir.
- Village iki JSON alanı tutar: `buildings` (sabit) ve `defenses` (taşınabilir, seviyeli). Alan ölçüsü balance'tan okunur.
- Match.seed Postgres Int olduğu için 31 bit üretilmeli.
- Yeni oyuncu: tüm şampiyonlar seviye 1, 0 altın, 0 odun. Seed tekrar çalıştırılabilir, var olan oyuncuya dokunmaz.
- Durum yayını `patchRate = 1000 / STATE_PATCH_HZ` (10 Hz).
- Yeni oyuncunun köyü: shared `createDefaultVillage(balance)`. Yükseltme bedeli ve çarpanı: `upgradeCost`, `upgradeStatMultiplier`.
- Ekonomi: ganimetin `raidRealTransferRatio` (%20) kadarı savunmacıdan, gerisi sistem; savunmacı kaybı kasanın `defenderMaxLossRatio` (%5) ile sınırlı; belediye düşünce `conquestBonus`.
- Seviye istemciden alınmaz: `CreateRoomOptions.squad` yalnızca şampiyon id'leri; sunucu `MatchInput` kurarken seviyeleri kayıttan doldurur.
