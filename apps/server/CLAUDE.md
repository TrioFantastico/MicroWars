# apps/server — Colyseus sunucusu (Parça C)

## Sorumluluk

Oda kodu ile 1v1 oda yönetimi, aşama döngüsü (bekleme → tanıtım → yerleşim → savaş → geçiş → baskın → sonuç), sunucu otoriter meydan savaşı (20 tick/sn, durum 10 Hz), baskın doğrulama (aynı sim'i yeniden çalıştırma), ekonomi ve kayıt (PostgreSQL + Prisma), misafir girişi.

## Klasör yapısı

```
prisma/schema.prisma   veritabanı şeması (generated client: src/generated, git'e girmez)
prisma/migrations/     migration'lar (git'e girer, elle düzenlenmez)
prisma.config.ts       Prisma 7 ayarı (DATABASE_URL kök .env'den)
Dockerfile, railway.json  yayın imajı ve Railway ayarı (docs/deploy.md)
src/
  index.ts             Colyseus Server + WebSocketTransport, oda tanımı
  config.ts            .env yükleme, ortam değişkenleri
  env.ts, checkEnv.ts  yayında zorunlu değişkenlerin denetimi (checkEnv: hata varsa süreci durdurur)
  cors.ts              yayında HTTP ve WebSocket'i CLIENT_ORIGIN ile sınırlar
  economy.ts           battleRewards(): meydan ödülü; raidTransfers(): baskın ekonomisi (saf hesap)
  village.ts           köy kaydı: kayıttan okuma denetimi, savunma taşıma ve yükseltme (saf; kurallar sim validateVillage'da)
  engine.ts            createEngine(), createRaid(): motor seçiminin tek yeri
  http.ts              Express uçları (/health, /auth/guest, /me, GET+PUT /me/village, /me/village/upgrade, /champions/unlock)
  rateLimit.ts         IP başına dakikalık istek sınırları (RATE_LIMITS), istemci adresi (X-Real-IP)
  auth/token.ts        oturum token'ı: signToken, verifyToken (tek doğrulama noktası)
  db/client.ts         Prisma Client + pg adapter (createDb)
  db/newPlayer.ts      yeni oyuncu verisi: başlangıç altını, bedelsiz şampiyonlar, varsayılan köy
  db/players.ts        PlayerStore: misafir bul/oluştur, profil, köy okuma/kaydetme, savunma yükseltme, şampiyon kilidi açma
  db/matches.ts        MatchStore: maç kaydı ve ödül dağıtımı (tek transaction)
  db/raids.ts          RaidStore: baskın transferleri ve baskın sonucu kaydı (tek transaction, maç başına bir kez)
  db/seed.ts           geliştirme verisi (3 oyuncu)
  rooms/MatchRoom.ts   1v1 oda: createMatchRoom({ players, matches, raids, balance }); onAuth, aşamalar, yerleşim, savaş, baskın, yeniden bağlanma
  rooms/raid.ts        raidSubmit komutlarını okuma, baskını yeniden simüle etme
  rooms/BattleRunner.ts motoru tick tick sürer: komut kuyruğu, yayınlanacak olaylar
  rooms/phases.ts      aşama sırası ve süreleri (balance.timings)
  rooms/MatchState.ts  oda durumu (Colyseus schema, shared MatchStateShape karşılığı)
```

## Komutlar

- Veritabanı: kökte `docker compose up -d` (Postgres 5432, Adminer http://localhost:8080)
- `pnpm --filter @microwars/server dev` → http://localhost:2567/health
- `pnpm --filter @microwars/server db:migrate` / `db:seed` / `db:generate` / `db:studio`
- Prisma Client `pnpm install` sırasında üretilir (postinstall). Şema değişikliği çektiysen: `db:migrate`.
- `pnpm --filter @microwars/server test` / `typecheck` / `build` / `start`

## Sınırlar

- Oyun kuralını kendisi yazmaz; motoru `@microwars/sim`'den kullanır (`createEngine()`, `BattleEngine` arayüzüyle).
- İstemciden gelen her mesaj doğrulanır (aşama, takım, slot, koordinat sınırı, yetenek hakkı); güvenilmez girdi.
- Ekonomi değerleri `balance.economy`'den; kazanç ve gerçek kayıp ayrı raporlanır.
- Oda durum alanı eklerken `@microwars/shared` protokolünü de güncellemek gerekir: önce kullanıcıya sor.
