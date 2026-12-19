# HANDOFF — Parça C: server (apps/server) + görsel pipeline

> Her 10 saatin son saatinde ve her görev sonunda güncellenir. Rotasyonda devralan kişi önce bunu okur.

**Son güncelleme:** (tarih, saat, kim)

## Bitenler

- Kurulum: Colyseus sunucusu, boş MatchRoom, /health, Prisma şeması (Player), docker-compose.

## Yarım kalanlar (dosya + nerede kaldı)

- (yok)

## Sıradaki 3 iş

1. Misafir girişi (cihaz kimliği → Player, oturum anahtarı).
2. Oda kodu: 6 haneli kodla oda açma/katılma, aşama döngüsü ve zamanlayıcılar.
3. Sahte `BattleEngine` ile 20 tick/sn sunucu döngüsü + görsel pipeline görevini Codex'e verme.

## Bilinen buglar

- (yok)

## Nasıl çalıştırılır ve test edilir

- `docker compose up -d` (Postgres + Adminer :8080)
- `pnpm --filter @microwars/server dev` → http://localhost:2567/health
- `pnpm --filter @microwars/server test` / `typecheck` / `build`
- Prisma: `db:migrate`, `db:generate`

## Verilmiş kararlar ve nedenleri

- Colyseus 0.18 + `@colyseus/schema` 5 (`schema()` + `t` builder; dekoratör yok). Neden: TS ayarında dekoratör gerekmiyor.
- Prisma 7: `prisma.config.ts` + `prisma-client` generator, çıktı `src/generated/prisma` (git dışı). Prisma Client henüz bağlı değil; bağlarken `@prisma/client` ve `@prisma/adapter-pg` eklenecek.
- Durum yayını `patchRate = 1000 / STATE_PATCH_HZ` (10 Hz).
- Yeni oyuncunun köyü: shared `createDefaultVillage(balance)`. Yükseltme bedeli ve çarpanı: `upgradeCost`, `upgradeStatMultiplier`.
- Ekonomi: ganimetin `raidRealTransferRatio` (%20) kadarı savunmacıdan, gerisi sistem; savunmacı kaybı kasanın `defenderMaxLossRatio` (%5) ile sınırlı; belediye düşünce `conquestBonus`.
- Seviye istemciden alınmaz: `CreateRoomOptions.squad` yalnızca şampiyon id'leri; sunucu `MatchInput` kurarken seviyeleri kayıttan doldurur.
