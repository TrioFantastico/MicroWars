# HANDOFF — Parça C: server (apps/server) + görsel pipeline

> Her 10 saatin son saatinde ve her görev sonunda güncellenir. Rotasyonda devralan kişi önce bunu okur.

**Son güncelleme:** 2026-12-24, Burak (C), sunucuda yeni şampiyon testi (#117)

## Bitenler

- Kurulum: Colyseus sunucusu, boş MatchRoom, /health, Prisma şeması (Player), docker-compose.
- DB: Player, OwnedChampion, Village, Match modelleri, `init` migration'ı, seed (3 oyuncu, varsayılan köy), `createDb()` ve `newPlayerData()` (`src/db`).
- Misafir girişi: `POST /auth/guest { deviceId, name? }` → `{ token, player }`; `GET /me` → profil, `GET /me/village` → `VillageLayout` (ikisi de `Authorization: Bearer <token>`). Hatalar: `{ error: { code, message } }`, 400 / 401.
- Oda (`src/rooms/MatchRoom.ts`): 6 haneli kod, `onAuth`'ta token + kadro doğrulama, takımlar, aşama zamanlayıcıları, `place` / `ready`, yerleşim bitince `opponentPlacements`. Kurallar `packages/sim/src/validate.ts`'te.
- İstemci bağlantısı: açan `client.create(ROOM_NAME, { token, squad })`, kod `room.roomId` (ve `state.code`); katılan `client.joinById(code, { token, squad })`.
- Hızlı maç (`MatchRoom.ts`, `index.ts`): iki taraf da `client.joinOrCreate(ROOM_NAME, { token, squad, mode: 'quick' })`. `filterBy(['mode'])` ile yalnız hızlı odalar birbirine eşleşir; kodlu odalar eskisi gibi private. 60 sn (`QUICK_WAIT_SECONDS`) rakip gelmezse `error { code: 'noOpponent' }` gider, oda kapanır. Arayan kopukken oda eşleştirmede görünmez. `mode` shared'da tip olarak yok (protokol değişmedi): `QUICK_MODE` sunucuda ve istemcide aynı olmalı.
- Savaş (`src/rooms/BattleRunner.ts`, `MatchRoom.ts`): `createEngine()` (`src/engine.ts`), 20 tick/sn, `state.units` + `battleTick` 10 Hz, `ability` mesajı, `battleEvents`, `battleResult`, `winner` ve Match kaydı (`src/db/matches.ts`).
- Menzilli vuruşlar (PR #80): `damage` olayı artık `battleEvents`'te, yalnız vuranın `behavior`'ı `ranged` veya `aoe` ise (`BattleRunner.ts`); yakın dövüş ve meteor hasarı gitmez. Ölçüm (rastgele kadrolu 200 maç, oyuncu başına): ortalama akış 75 → 483 B/sn, en büyük mesaj 251 → 1095 B.
- Yeniden bağlanma (`MatchRoom.ts`: `onDrop`, `onReconnect`, `finishIfAbandoned`): koltuk 30 sn tutulur, savaş durmaz; bağlı oyuncu kalmazsa savaş hemen sonuçlanıp kaydedilir, oda kapanır.
- Şampiyon kilidi: `POST /champions/unlock { championId }` (Bearer token) → güncel profil. Hatalar: 409 `alreadyUnlocked`, 400 `insufficientGold` / `unknownChampion`, 401. Profil yanıtlarında (`/auth/guest`, `/me`, unlock) `unlockedChampions: string[]` var.
- `ENFORCE_CHAMPION_LOCKS=true` iken oda, kilidi açılmamış şampiyonlu kadroyu `onAuth`'ta reddeder (varsayılan kapalı). Yayında açık (2026-12-20); `pnpm smoke` kadrosu bedelsiz şampiyonlardan oluştuğu için etkilenmez, canlıda geçti. Kilitli kadronun reddi canlıda denenmedi.
- Yeni şampiyon (#117): `balance.json`'a kayıt eklemek sunucuda yeter (kadro doğrulama, kilit açma). Bedelsiz (`unlockCost` 0) şampiyonlar profil okunurken eklenir (`withFreeChampions`, `src/db/players.ts`); böylece şampiyondan önce açılmış hesaplarda da açıktır, migration gerekmez. Testler: `src/newChampion.test.ts`.
- Meydan ödülü (`src/economy.ts` `battleRewards`): `balance.economy.battleWin` / `battleLoss`, maç kaydıyla aynı transaction'da bakiyelere eklenir (`src/db/matches.ts`). `result` aşamasında herkese kendi `report` mesajı gider; baskın yapılmadıysa `raid: null`, `conquestBonus: null`, `defenderLoss` 0.
- Geçiş (`MatchRoom.ts`: `transitionResult`, `handleRaidDecision`): savaş bitince sim'in `transition`'ı kazanana uygulanır, `transition` mesajı iki oyuncuya da `battleResult`'ın hemen ardından gider. `raidDecision { raid }` yalnızca geçişte ve kazanandan kabul edilir: `true` baskını hemen başlatır, `false` doğrudan `result`, karar gelmezse süre dolunca baskın. Hatalar: `wrongPhase`, `notWinner`, `invalidRaidDecision`.
- Baskın (`MatchRoom.ts`: `startRaid`, `handleRaidSubmit`, `settleRaid`; `src/rooms/raid.ts`): aşama başlayınca rakibin köyü `players.getVillage` ile okunur, `raidStart` (`RaidInput`) yalnızca saldırana gider. Saldıran bitince `raidSubmit { commands }` yollar; sunucu aynı girdiyle `createRaidEngine`'i yeniden çalıştırır, sonuç yalnızca bu hesaptır. Komutlar `raidDrop`, `raidOrder`, `raidRetreat`; her biri kendi tick'inde uygulanır, geri çekilme baskını o tick'te bitirir. İlk geçerli gönderim aşamayı bitirir. Hatalar: `wrongPhase`, `notWinner`, `invalidRaidCommands` (baskın sürer, yeniden yollanabilir).
- Baskında sayfa yenileme: `onReconnect` `raidStart`'ı düz `send` ile yollar. `afterNextPatch` kullanılmaz: Colyseus o mesajı katılma onayını beklemeden, tam durumdan önce iletir; canlıdaki gecikmede istemci "Rapor bekleniyor"da kalıyordu. Yenileyende 15 sn'den az kaldıysa istemci boş `raidSubmit` yollar, baskın ganimetsiz ama normal yoldan (`settleRaid`) kapanır. Kararı istemci verir: sunucu yenileme ile kısa kopmayı ayıramaz, kendisi kapatsaydı kısa kopmada süren baskının ganimeti yanardı.
- Baskın ekonomisi: `raidTransfers` (`src/economy.ts`, saf hesap) ve `createRaidStore(db, balance).settleRaid({ matchId, result })` (`src/db/raids.ts`): bakiyeler, `Match.raidSettledAt` ve `Match.raidResult` tek transaction'da. Rapor: saldıranın `earned`'ü meydan ödülü + `loot` + `conquestBonus`; `raid`, `defenderLoss`, `conquestBonus` iki raporda da aynı.
- Baskın tekrarı (ekip onaylı, 2026-12-20): `report.replay?: { input: RaidInput, commands: Command[] }`, sunucunun doğrulamada kullandığı girdi ve komutlar; iki oyuncuya da gider. Baskın yapılmadıysa alan hiç yoktur. DB'ye yazılmaz. Ayrı komut sayısı sınırı yok; `raidSubmit` en fazla 4 KB olduğu için (Colyseus mesaj sınırı) komutlar da bununla sınırlıdır.
- Ganimet gerçek motordan gelir (PR #36): `RaidResult.loot` tam sayıdır, %20 payı bundan hesaplanır, %5 kasa sınırı bu payı keser (`raidTransfers`). Uçtan uca test: `MatchRoom.test.ts` "goblin kadrosu…" (varsayılan köy, gerçek motor ve hesap; kasalar bellekte, Postgres yok).
- Köy kaydı (`src/village.ts`, `src/db/players.ts`): `PUT /me/village { defenses: VillageStructure[] }` (Bearer token) → güncel `VillageLayout`. Hatalar: 400 `invalidVillage` (`message` = neden), 401. `getVillage` kaydı `validateVillage`'dan geçirir; geçmezse konumları varsayılana sıfırlayıp kaydeder, savunma seviyeleri korunur.
- Savunma yükseltme: `POST /me/village/upgrade { structureId }` (Bearer token) → `{ player, village }` (güncel profil ve köy). Seviye bir artar, bedel `upgradeCost`'tan. Hatalar: 400 `unknownDefense` (sabit binalar dahil) / `insufficientWood`, 409 `maxLevel`, 401.
- Havanın kaldırılması (ekip, 2026-12-20): `village.maxDefenses.havan` 0 olunca havanlı kayıt ilk okumada (`GET` / `PUT /me/village`, yükseltme, baskın) `resetVillage` ile yeni varsayılan köye geçer; ayrı migration yok. Konumlar sıfırlanır, `okcu_kulesi_1` ve `barikat_1` seviyesi korunur, havan seviyesi düşer. Havanlı `PUT` 400 `invalidVillage` ("havan oyundan kaldırıldı…"), havan yükseltme 400 `unknownDefense`. Testler `src/noHavan.fixture.ts` ile; balance.json değişikliği Badu'nun sim PR'ında.
- Yayın hazırlığı (Railway; adımlar `docs/deploy.md`): `apps/server/Dockerfile`, kökte `.dockerignore`; servis ayarları Railway'de durur, `apps/server/railway.json` artık kullanılmıyor. Konteyner sırası: `checkEnv` → `prisma migrate deploy` → sunucu. Sunucu ve Postgres yayında (2026-12-20): https://microwarsserver-production.up.railway.app; `CLIENT_ORIGIN` istemci adresini, `http://localhost:5173`'ü ve Android uygulaması için `https://localhost`'u içerir.
- İstemci yayını: https://microwarsclient-production.up.railway.app, `deploy/client.Dockerfile` + Caddy; ayarlar `docs/deploy.md` "İstemci" bölümünde.
- Ortam denetimi (`src/env.ts`, `src/checkEnv.ts`): production'da `DATABASE_URL`, `SESSION_SECRET` (örnek değer de olmaz) ve `CLIENT_ORIGIN` yoksa hepsini listeleyip durur.
- Adres kısıtı (`src/cors.ts`): production'da yalnız `CLIENT_ORIGIN`.
- İstek sınırları (`src/rateLimit.ts`): IP başına dakikada 30 yeni misafir hesabı (`RATE_LIMIT_GUEST_PER_MIN` ile ayarlanır; sunumda herkes aynı Wi-Fi'da), 20 `POST /me/village/upgrade`, 20 `POST /champions/unlock`, 30 `PUT /me/village`. Aşılınca 429 `rateLimited` + `Retry-After`. Var olan cihazın girişi sayılmaz: istemci her oda ve köy açılışında `/auth/guest` çağırır. Sayaçlar bellekte, yeniden başlatınca sıfırlanır.

## Yarım kalanlar (dosya + nerede kaldı)

- (yok)

## Sıradaki işler

Onaylı sıra (Burak, 2026-12-20). Kadro aşaması iptal edildi (ekip, 2026-12-20): kadro eşleşmeden önce kilitlenir.

1. İstemcinin baskın sahnesi (B) ile uçtan uca deneme: `raidStart` → yerel sim → `raidSubmit`.

MVP 5 şampiyonla kalır, yeni şampiyon yok.

Görsel hat: görev `assets/CODEX_TASK.md`, ilk çıktı (barbar: render script'i, atlas, takım maskesi) main'de (PR #23). Kare adı sözleşmesi: `<idle|walk|attack|death>_<G|GD|D|KD|K>_<NN>` (2 haneli, ör. `walk_GD_00`).

Okçu, dev, goblin ve büyücü aynı komutla üretilir. Son argüman olarak `okcu`, `dev`, `goblin` veya `buyucu` verin. Dev 96 px, diğerleri 64 px kare kullanır. Her atlasın ayak noktası (0.5, 0.75) konumundadır. İki takımın önizlemeleri `assets/renders/<id>/preview.png` dosyasındadır.

Zeminler için `blender -b --factory-startup --python-exit-code 1 -P assets/scripts/render_terrain.py -- grass` komutunu sırasıyla `grass`, `dry`, `dirt` ve son olarak `decor` ile çalıştırın. Çıktılar `apps/client/public/assets/terrain/` altında. Üç opak 512×512 doku 1:1 döşenir. Saydam `decor.png` ve `decor.json` atlasında `dirt_patch_00–03`, `tuft_00–05`, `stone_00–03`, `flower_00–02` kareleri (0.5, 0.75) taban noktasını kullanır. Her zeminin 3×3 kontrolü `assets/renders/<id>/preview.png`, süslerin karşılaştırması [ortak önizlemede](terrain-preview.png).

Arayüz için Blender 5.3.1 ile kökte `blender -b --factory-startup --python-exit-code 1 -P assets/scripts/render_ui.py` çalıştırın. `apps/client/public/assets/ui/` altında `logo.png` (1024×320), `logo_512.png` (512×160) ve 128×128 ikonlar (`gold`, `wood`, `banner`, `meteor`, `sound_on`, `sound_off`) üretilir. `avatars/avatar_0.png` ile `avatar_5.png` arasındaki 96×96 portreler sırasıyla `barbar`, `okcu`, `dev`, `goblin`, `buyucu` ve ek karakter şövalyedir. [Önizlemedeki](ui-preview.png) dairelerin zemini PNG’lerde saydamdır.

Aynı komut `ui_effects.py` ile `apps/client/public/assets/effects/effects.png` ve `effects.json` üretir. Tüm karelerin merkezi (0.5, 0.5). `arrow` (24×8) sağa bakar. `arrow_trail` (48×8) ve `magic_orb` (16×16) döngülüdür. `hit_spark` (16×16) bir kez oynar. Üç animasyonun kareleri `_00`–`_03` eklerini kullanır ve 20 kare/sn hızında oynatılır.

Android görsellerini de `render_ui.py` üretir. [Capacitor Assets](https://github.com/ionic-team/capacitor-assets#custom-mode) için kaynak dizini `--assetPath assets/app-icon`. `icon-only.png` ve `icon-1024.png` aynı opak ikondur. `icon-foreground.png` ve `icon-background.png` 1024×1024 katmanlardır. Betik, ön planı [Android güvenli alanına](https://developer.android.com/develop/ui/views/launch/icon_design_adaptive) göre denetler. `splash.png` 2732×2732 boyutundadır. Önizlemenin son satırı kare ikonu, iki maske örneğini ve açılış ekranını gösterir.

Sunum görselleri (`docs/sunum/`: `acilis`, `dongu`, `mimari`, `kapanis`, 1920×1080) kökte `/usr/bin/python3 assets/scripts/render_presentation.py` ile üretilir (Pillow ve numpy gerekir). Metinler, piksel yazı tipi ve QR kod script içindedir; istemci adresi değişirse yeniden üretilmeli.

## Görsel işleri: Codex alt ajanı

Görsel (`assets`) işlerini Claude, `codex exec` ile alt ajan olarak Codex'e yaptırır (Burak, 2026-12-20). Yalnızca görsel işleri için geçerlidir.

1. Güncel `origin/main`'den ayrı worktree açılır: `git fetch origin && git worktree add ../microWars-<iş> -b feat/assets-<iş> origin/main`
2. Codex worktree içinde, arka planda ve onay sormadan çalışır: `codex exec -s workspace-write "<görev>" > /tmp/codex-<iş>.log 2>&1`. Görev metni `assets/AGENTS.md` ve `assets/CODEX_TASK.md`'ye uymasını ister.
3. Bitince logun yalnızca son 20 satırı okunur, çıktı ve önizleme denetlenir.
4. Push ve PR'ı Claude yapar, merge kararı Burak'ındır. Merge'den sonra worktree ve branch silinir.

## Bilinen buglar

Hile denetimi (2026-12-20), düzeltilmedi, ekip kararı gerekir:

- Baskının gerçek süresi denetlenmez: saldıran `raidStart` ile köyü ve tohumu alır, süre dolana kadar yerelde sınırsız deneyip en iyi komutları yollayabilir. Çözüm komutları canlı yollamaktır (protokol değişir).
- İki misafir hesabıyla kendine karşı maç yapıp ödül toplanabilir; aynı oyuncu engeli yalnız hesap id'sine bakar. Hesap açma sınırı bunu yavaşlatır, engellemez.

Sağlam çıkanlar: `raidSubmit`'te tür, tamsayı tick (≥ 1) ve biçim denetlenir. Tick üst sınırı ve ayrı komut sayısı sınırı yok ama etkisiz: baskın bitişinden sonraki tick'ler hiç işlenmez, mesaj 4 KB ile sınırlı, slot başına tek bırakma ve 2 emir hakkını motor uygular. Aynı baskın iki kez ödenmez (aşama denetimi + `raidSettledAt` koşulu). Eşzamanlı yükseltme köy satırı kilidiyle sıralanır, bakiye eksiye düşmez.

## Nasıl çalıştırılır ve test edilir

- `pnpm smoke` (varsayılan canlı, `SERVER_URL` ile yerel): önce hızlı eşleşme, sonra kodlu odada tam maç; saldıran baskında sayfa yeniler gibi kopup döner. O an canlıda rakip arayan biri varsa hızlı maç adımı onunla eşleşip başarısız olabilir; yeniden çalıştır.
- `docker compose up -d` (Postgres + Adminer :8080)
- `pnpm --filter @microwars/server dev` → http://localhost:2567/health
- `pnpm --filter @microwars/server test` / `typecheck` / `build`
- Prisma: `db:migrate`, `db:seed`, `db:generate` (ilk kurulum: kökte `.env.example` → `.env`, sonra `db:migrate`, `db:seed`)
- `.env`'de `SESSION_SECRET` zorunlu, yoksa sunucu açılmaz.
- Depo testleri gerçek Postgres ister: `TEST_DATABASE_URL=... pnpm --filter @microwars/server test`; verilmezse atlanır. CI'da Postgres servisiyle koşar (`.github/workflows`). Ayrı bir veritabanı kullan (ör. `microwars_test`), önce `DATABASE_URL=<test adresi> prisma migrate deploy`.

### Sunum hesabını sıfırlama (`demo:reset`)

Oyuncuyu sunum haline döndürür: 2000 altın, 5000 odun, yalnız bedelsiz şampiyonlar (dev ve büyücü kilitli), varsayılan köy, savunmalar seviye 1. Önce mevcut durumu yazdırır; `--yes` olmadan yazmaz. Mantık `apps/server/src/demo/resetAccount.ts`, giriş `scripts/demo/reset-account.ts`.

- Yerelde: `pnpm demo:reset <oyuncu-id>`, sonra `--yes` ile. Kök `.env`'deki `DATABASE_URL` kullanılır.
- Canlıda: veritabanına dışarıdan erişim yok ve imajda `scripts/` ile `tsx` bulunmaz; komut sunucu kapsayıcısında derlenmiş dosyayla çalışır. `railway ssh -s @microwars/server -e production` ile bağlan, ardından:
  `cd /app/apps/server && node dist/demo/resetAccount.js <oyuncu-id>`, çıktı doğruysa aynı komut `--yes` ile. Önce bu sürüm yayında olmalı. Canlıda henüz denenmedi.
- Oyuncu id'si: o cihazın tarayıcısında Network sekmesinde `GET /me` yanıtındaki `id`.
- Maç sırasında çalıştırma: maç sonu ödülü sıfırlanan bakiyeye eklenir. Oyun açıksa sonra sayfayı yenile.

## Verilmiş kararlar ve nedenleri

- Ödül (Burak'ın kararı, 2026-12-20): kopan oyuncu, dönemese de ödül alır; savaş bitmeden `room.leave()` ile çıkan kazansa bile almaz (yalnızca `CloseCode.CONSENTED` çıkış sayılır).
- Baskın kararları (Burak, 2026-12-20): `raidDecision` 10 sn içinde gelmezse baskın başlar, yalnızca açıkça vazgeçilirse atlanır; `raid: true` süreyi beklemeden hemen başlatır. `raidSubmit`, süre dolduktan sonra 5 sn daha beklenir (`phaseEndsAt` payı içermez); gelmezse ödeme yapılmaz, `raid: null`, meydan ödülü korunur.
- Baskında kopma (Burak, 2026-12-20): saldıran dönmezse süre + pay dolunca ödemesiz biter; baskın sürerken her dönüşte aynı `raidStart`'ı yeniden alır (sayfa yenileme), süre sıfırlanmaz. Kabul edilen bedel: yenileyen, kalan sürede baştan dener. İstemci, baskını zaten oynatıyorsa (kısa kopma) yinelenen `raidStart`'ı yok saymalı. Savunan koparsa baskın sürer, raporu dönünce gelir. Savunan odadan çıkarsa (yeni oda açar, sayfayı kapatır) da ödeme eksiksiz yapılır, yalnızca raporu alamaz; testler `MatchRoom.test.ts` "savunan …" (Postgres'li olanlar `TEST_DATABASE_URL` ister).
- `RaidInput.seed` maçın tohumudur; köy baskın başında bir kez okunur, sonradan taşınan savunma baskını etkilemez.
- Baskın veya maç kaydı yazılamazsa rapor `raid`'i gösterir ama `earned` ve `defenderLoss` ödenmeyeni içermez. Rakibin köyü okunamazsa beklemeden sonuca geçilir.
- İstemciye not: WebSocket mesaj sınırı 4 KB (Colyseus varsayılanı), aşan bağlantı kapanır. `raidSubmit`'te yalnızca motorun kabul ettiği komutlar yollanmalı, her dokunuş değil.
- Sunucu baskının gerçekten oynandığı süreyi denetlemez: komutların tick'i ve gönderim zamanı istemciye güvenir, sonuç yine motorun hesabıdır.
- Baskın ekonomisi: %5 sınırı altın ve oduna ayrı ayrı, baskın anındaki kasadan uygulanır. Sınır saldıranın ganimetini azaltmaz, farkı sistem öder. Bakiyeler Int olduğu için ganimet ve kayıp aşağı yuvarlanır.
- Bir maçın baskını bir kez ödenir: `Match.raidSettledAt` ödemeyle aynı transaction'da, boş olması koşuluyla doldurulur. İkinci çağrı hata fırlatır; ödeme yarıda kalırsa alan boş kalır, yeniden denenebilir.
- `settleRaid` oyuncu satırlarını id sırasıyla `FOR NO KEY UPDATE` ile kilitler: sınır hep güncel kasadan hesaplanır, `saveMatch` ile kilitlenmez (`FOR UPDATE` yabancı anahtar kilidiyle çakışırdı).
- `report` kaydı bekler ve gerçekten verilen ödülü gösterir: kayıt başarısızsa `earned` 0. Kopukken yollanan rapor dönünce bir kez gelir. Terk edilen savaşta (oda hemen kapanır) ödül yazılır, rapor yollanmaz.
- Colyseus 0.18 + `@colyseus/schema` 5 (`schema()` + `t` builder; dekoratör yok). Neden: TS ayarında dekoratör gerekmiyor.
- Prisma 7: `prisma.config.ts` + `prisma-client` generator, çıktı `src/generated/prisma` (git dışı). Bağlantı `@prisma/adapter-pg` ile, `src/db/client.ts`.
- Prisma 7'de `migrate dev` client üretmez. Client `postinstall`'da, ayrıca `db:migrate` sonunda üretilir; typecheck/test/build üretmez, paralel çalışabilir.
- Village iki JSON alanı tutar: `buildings` (sabit) ve `defenses` (taşınabilir, seviyeli). Alan ölçüsü balance'tan okunur.
- `PUT /me/village` yalnızca taşır: sahip olunan her savunma, kayıttaki türüyle listede olmalı. Eksik savunma kabul edilseydi seviyesi kalıcı silinirdi; tür değişseydi seviye başka türe geçerdi. Seviye hep kayıttan yazılır; yollanan yalnızca denetlenir (kayıttakinden yüksekse 400).
- Savunma yükseltme tek transaction: önce köy satırı kilitlenir (eşzamanlı istekler sıraya girer), odun bakiye koşuluyla düşülür, sonra seviye yazılır. Aynı istek iki kez gelirse iki seviye yükseltir; istemci düğmeyi yanıt gelene kadar kapatmalı.
- Köy sıfırlama (Burak, 2026-12-20): kayıt geçersizse yalnızca konumlar varsayılana döner, savunma seviyeleri yapı id'sine göre korunur (`resetVillage`). Varsayılan köyde id'si olmayan savunma düşer; `defaultDefenses` id'leri bu yüzden değiştirilmemeli.
- Match.seed Postgres Int olduğu için 31 bit üretilmeli.
- Yeni oyuncu: `economy.startingGold` altın, 0 odun, yalnızca `unlockCost` 0 olan şampiyonlar seviye 1 (`newPlayerData`; seed de bunu kullanır). Seed tekrar çalıştırılabilir; var olan oyuncunun yalnızca geçersiz kalmış köyünü sıfırlar: kilitten önce oluşan yerel oyuncularda 5 şampiyon açık ve 0 altın kalır.
- Kilit açma tek transaction: önce `OwnedChampion` eklenir, sonra altın bakiye koşuluyla düşülür; eşzamanlı istekler iki kez ödemez, bakiye eksiye inmez.
- Token: HMAC-SHA256 imzalı `{ playerId, exp }`, 30 gün, `node:crypto`. Doğrulama yalnızca `verifyToken`'da; Colyseus `onAuth` da onu kullanacak.
- `deviceId` giriş anahtarı gibidir, hiçbir yanıtta dönmez. Var olan oyuncuya gelen `name` yok sayılır.
- CORS başlıklarını Colyseus ekler, ayrıca middleware yok. Geliştirmede her `Origin` kabul edilir. Production'da `restrictOrigins`, `matchMaker.controller.getCorsHeaders`'ı ezer (HTTP + matchmake) ve WebSocket el sıkışmasında izinsiz adrese 403 döner. `Origin` yollamayan istemci (sağlık denetimi, curl) engellenmez; asıl koruma token'dır.
- İstemci adresi yayında `X-Real-IP`'den okunur (Railway'in belgelediği başlık), `trust proxy` açılmaz: Express onunla `X-Forwarded-For` okur, Railway atlama sayısını garanti etmez. IPv6'da /64 bloğu tek adres sayılır. Aynı ağdaki oyuncular sınırı paylaşır.
- `prisma` paketi `dependencies`'te: migration yayında da çalışır. `importFileExtension = "js"` şemada sabit; yoksa Docker'da `.ts` import'lu client üretilir ve sunucu açılmaz.
- Railway `railway.json` desteğini kaldırdı (2026-12-20): ayarlar doğrudan sunucu servisinde, listesi `docs/deploy.md`'de.
- Oda kimliği = oda kodu. Kodlu oda private: `join` / `joinOrCreate` ile bulunmaz, yalnızca `joinById`. Maç başlayınca kilitlenir, ayrılanın yerine girilemez.
- Aşama adları shared'daki gibi: ilk aşama `waiting`. Koordinatlar her zaman dünya koordinatı; takım 1 için çevirme istemcide.
- `place` her seferinde tüm yerleşimi değiştirir; `ready` sonrası yerleşim kilitlenir. İki taraf hazırsa savaş erken başlar.
- `opponentPlacements` yerleşmeyen askerleri de varsayılan sırada içerir.
- Savaşı zamanlayıcı değil motor bitirir; `phaseEndsAt` yalnızca en uzun süreyi gösterir.
- Komut tick'i = uygulanacağı `frame.tick` (son işlenen tick + 1; ilk step tick 1). Sunucu yalnızca biçimi denetler; hak sayısını ve arena sınırını motor uygular, fazla veya arena dışı komut hata dönmeden yok sayılır. İstemci onayı `meteor` `cast` olayıdır.
- Yayın sırası: durum yaması → `battleEvents` (varsa) → savaş bittiyse `battleResult` → `transition`. Bunlar `broadcast` ile gider: Colyseus, `client.send(..., { afterNextPatch })` mesajlarını aynı yamadaki `broadcast`'lerden önce iletir, karıştırılırsa sıra bozulur. Ölen birimler `units`'te `dead` olarak kalır.
- Oda döngüsü oda boyunca açıktır: Colyseus'ta döngü durdurulursa `clock` (aşama süreleri) de durur.
- Kopma (`onDrop`) ile çıkma (`room.leave()` → `onLeave`) ayrıdır: çıkan geri dönemez. İkisinde de `connected` false olur ve maç sürer.
- Dönen oyuncu güncel durumu Colyseus'tan alır. Kaçırdığı `battleEvents` tekrarlanmaz; o yokken giden `battleResult`, `transition` ve `report` sırasıyla bir kez yollanır. Kazanan kopuksa karar süresi işler, dönerse süre dolana kadar karar verebilir.
- Savaşta bağlı oyuncu kalmayınca 30 sn beklenmez: motor tek seferde sonuna kadar çalışır (en uzun savaş ölçümde ~57 ms), maç kaydedilir, oda kapanır. İkisi de savaştan önce koptuysa aynı şey savaş başlarken olur; savaş başlamadan iki koltuk da boşalırsa maç kaydı oluşmaz.
- İstemci SDK'sı kopmada kendiliğinden yeniden bağlanır, ama yalnızca odada en az 5 sn kalmışsa (`room.reconnection.minUptime`). Sayfa yenilenirse `client.reconnect(room.reconnectionToken)` gerekir; token'ı istemci saklamalı.
- Maç kaydı yazılamazsa hata loglanır, maç sürer. Motor hata fırlatırsa yalnızca o oda kapanır.
- `NODE_ENV=production` iken aynı oyuncu iki koltuk alamaz; geliştirmede iki sekmeyle test için serbest. Yayın ortamında `NODE_ENV` mutlaka ayarlanmalı.
- Durum yayını `patchRate = 1000 / STATE_PATCH_HZ` (10 Hz).
- Yeni oyuncunun köyü: shared `createDefaultVillage(balance)`. Yükseltme bedeli ve çarpanı: `upgradeCost`, `upgradeStatMultiplier`.
- Ekonomi: ganimetin `raidRealTransferRatio` (%20) kadarı savunmacıdan, gerisi sistem; savunmacı kaybı kasanın `defenderMaxLossRatio` (%5) ile sınırlı; belediye düşünce `conquestBonus`.
- Seviye istemciden alınmaz: `CreateRoomOptions.squad` yalnızca şampiyon id'leri; sunucu `MatchInput` kurarken seviyeleri kayıttan doldurur.
