# HANDOFF — Parça C: server (apps/server) + görsel pipeline

> Her 10 saatin son saatinde ve her görev sonunda güncellenir. Rotasyonda devralan kişi önce bunu okur.

**Son güncelleme:** 2026-12-20, Burak (C), PR 4 (savaş döngüsü)

## Bitenler

- Kurulum: Colyseus sunucusu, boş MatchRoom, /health, Prisma şeması (Player), docker-compose.
- DB: Player, OwnedChampion, Village, Match modelleri, `init` migration'ı, seed (3 oyuncu, varsayılan köy), `createDb()` ve `newPlayerData()` (`src/db`).
- Misafir girişi: `POST /auth/guest { deviceId, name? }` → `{ token, player }`; `GET /me` → profil, `GET /me/village` → `VillageLayout` (ikisi de `Authorization: Bearer <token>`). Hatalar: `{ error: { code, message } }`, 400 / 401.
- Oda (`src/rooms/MatchRoom.ts`): 6 haneli kod, `onAuth`'ta token + kadro doğrulama, takımlar, aşama zamanlayıcıları, `place` / `ready`, yerleşim bitince `opponentPlacements`. Kurallar `packages/sim/src/validate.ts`'te.
- İstemci bağlantısı: açan `client.create(ROOM_NAME, { token, squad })`, kod `room.roomId` (ve `state.code`); katılan `client.joinById(code, { token, squad })`.
- Savaş (`src/rooms/BattleRunner.ts`, `MatchRoom.ts`): `createEngine()` (`src/engine.ts`), 20 tick/sn, `state.units` + `battleTick` 10 Hz, `ability` mesajı, `battleEvents`, `battleResult`, `winner` ve Match kaydı (`src/db/matches.ts`).

## Yarım kalanlar (dosya + nerede kaldı)

- (yok)

## Sıradaki 3 iş

1. Bağlantı kopması: savaş sürer, `allowReconnection` 30 sn. Şu an iki oyuncu da savaşta çıkarsa oda kapanır ve maç kaydedilmez.
2. Geçiş ve baskın: `TransitionFn` sim'de hazır olunca `transition` / `raidStart`, baskın doğrulama, ekonomi (Blok 2).
3. `assets/CODEX_TASK.md` (Blender render hattı görevi).

## Bilinen buglar

- (yok)

## Nasıl çalıştırılır ve test edilir

- `docker compose up -d` (Postgres + Adminer :8080)
- `pnpm --filter @microwars/server dev` → http://localhost:2567/health
- `pnpm --filter @microwars/server test` / `typecheck` / `build`
- Prisma: `db:migrate`, `db:seed`, `db:generate` (ilk kurulum: kökte `.env.example` → `.env`, sonra `db:migrate`, `db:seed`)
- `.env`'de `SESSION_SECRET` zorunlu, yoksa sunucu açılmaz.
- Depo testleri gerçek Postgres ister: `TEST_DATABASE_URL=... pnpm --filter @microwars/server test`; verilmezse atlanır (CI'da da).

## Verilmiş kararlar ve nedenleri

- Colyseus 0.18 + `@colyseus/schema` 5 (`schema()` + `t` builder; dekoratör yok). Neden: TS ayarında dekoratör gerekmiyor.
- Prisma 7: `prisma.config.ts` + `prisma-client` generator, çıktı `src/generated/prisma` (git dışı). Bağlantı `@prisma/adapter-pg` ile, `src/db/client.ts`.
- Prisma 7'de `migrate dev` client üretmez. Client `postinstall`'da, ayrıca `db:migrate` sonunda üretilir; typecheck/test/build üretmez, paralel çalışabilir.
- Village iki JSON alanı tutar: `buildings` (sabit) ve `defenses` (taşınabilir, seviyeli). Alan ölçüsü balance'tan okunur.
- Match.seed Postgres Int olduğu için 31 bit üretilmeli.
- Yeni oyuncu: tüm şampiyonlar seviye 1, 0 altın, 0 odun. Seed tekrar çalıştırılabilir, var olan oyuncuya dokunmaz.
- Token: HMAC-SHA256 imzalı `{ playerId, exp }`, 30 gün, `node:crypto`. Doğrulama yalnızca `verifyToken`'da; Colyseus `onAuth` da onu kullanacak.
- `deviceId` giriş anahtarı gibidir, hiçbir yanıtta dönmez. Var olan oyuncuya gelen `name` yok sayılır.
- CORS başlıklarını Colyseus ekler, ayrıca middleware yok.
- Oda kimliği = oda kodu. Oda private: `join` / `joinOrCreate` ile bulunmaz, yalnızca `joinById`. Maç başlayınca kilitlenir, ayrılanın yerine girilemez.
- Aşama adları shared'daki gibi: ilk aşama `waiting`. Koordinatlar her zaman dünya koordinatı; takım 1 için çevirme istemcide.
- `place` her seferinde tüm yerleşimi değiştirir; `ready` sonrası yerleşim kilitlenir. İki taraf hazırsa savaş erken başlar.
- `opponentPlacements` yerleşmeyen askerleri de varsayılan sırada içerir.
- Geçiş ve baskın şimdilik yalnızca süreyle ilerler; `raidDecision`, `raidSubmit` mesajlarına `unsupportedMessage` hatası döner.
- Savaşı zamanlayıcı değil motor bitirir; `phaseEndsAt` yalnızca en uzun süreyi gösterir.
- Komut tick'i = uygulanacağı `frame.tick` (son işlenen tick + 1; ilk step tick 1). Sunucu yalnızca biçimi denetler; hak sayısını ve arena sınırını motor uygular, fazla veya arena dışı komut hata dönmeden yok sayılır. İstemci onayı `meteor` `cast` olayıdır.
- Yayın sırası: durum yaması → `battleEvents` (varsa) → savaş bittiyse `battleResult`. Ölen birimler `units`'te `dead` olarak kalır.
- Oda döngüsü oda boyunca açıktır: Colyseus'ta döngü durdurulursa `clock` (aşama süreleri) de durur.
- Maç kaydı yazılamazsa hata loglanır, maç sürer. Motor hata fırlatırsa yalnızca o oda kapanır.
- `NODE_ENV=production` iken aynı oyuncu iki koltuk alamaz; geliştirmede iki sekmeyle test için serbest. Yayın ortamında `NODE_ENV` mutlaka ayarlanmalı.
- Durum yayını `patchRate = 1000 / STATE_PATCH_HZ` (10 Hz).
- Yeni oyuncunun köyü: shared `createDefaultVillage(balance)`. Yükseltme bedeli ve çarpanı: `upgradeCost`, `upgradeStatMultiplier`.
- Ekonomi: ganimetin `raidRealTransferRatio` (%20) kadarı savunmacıdan, gerisi sistem; savunmacı kaybı kasanın `defenderMaxLossRatio` (%5) ile sınırlı; belediye düşünce `conquestBonus`.
- Seviye istemciden alınmaz: `CreateRoomOptions.squad` yalnızca şampiyon id'leri; sunucu `MatchInput` kurarken seviyeleri kayıttan doldurur.
