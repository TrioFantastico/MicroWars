# TASKS

Parçalar: **A = sim**, **B = client**, **C = server** (+ görsel pipeline). Rotasyon: A→B→C→A (Blok 2’de rotasyon yerine sabit roller, aşağıda).
Her 3 saatte entegrasyon kontrolü. Her 10 saatin son saati devir ritüeli (handoff dosyaları güncellenir).

## Saat 0-2: Kurulum

- [x] Monorepo iskeleti, sözleşmeler (shared), balance.json, dokümanlar, CI, main koruması
- [ ] Ekip kurulum PR'ını birlikte inceler ve merge eder
- [x] Açık sorular kapatıldı: ganimet, köy, yükseltmeler, varsayılan yerleşim (PROJECT.md)

## Blok 1 (saat 2-10)

**Hedef:** tarayıcıda iki oyuncu oda kodu ile yerleşim → savaş → kazanan.

### A — sim

- [x] MatchInput'tan birim oluşturma (yerleşim grupları + varsayılan sıra)
- [x] Hedefleme (en yakın düşman, eşitlikte küçük id) ve hareket
- [x] Saldırı, hasar, ölüm; davranışlar: melee, ranged, tank, raider, aoe
- [x] Barbar pasifi (düşük canda saldırı hızı)
- [x] Meteor (2 sn gecikme, alan hasarı)
- [x] Zafer: yok etme, süre dolunca can oranı, ilk hasar
- [x] Determinizm testi (aynı girdi → aynı hash)
- [x] CLI (fixture çalıştırma + özet)
- [x] Eşzamanlı tick (karar → hasar → ölüm) + simetri testi, CLI --balance
- [x] Şampiyon kilidi: balance.json `unlockCost` + `economy.startingGold`, şampiyon yükseltme bedeli kaldırıldı
- [x] Kural testleri: hedefleme eşitliği, zaferin 3 durumu, meteor (hasar, hak, dost ateşi, arena dışı), barbar pasifi, ilk hasar belirleyici değilse tohumlu RNG
- [x] Sonuç nedeni `tiebreak` (shared `BattleEndReason`)
- [x] Dikey arena 24x40 (balance + testler + fixture; onaylandı ve merge edildi, PR #24)

### B — client

- [x] Sahne akışı: Menü (oda aç / kodla katıl / antrenman), Kadro, Tanıtım, Yerleşim, Savaş, Sonuç (iskelet)
- [x] İzometrik arena çizimi (2:1, takım parametreli dönüşüm, tanıtım kamerası)
- [x] Yerleşim ekranı (kendi yarı alan, slot gruplara bölme, 30 sn sayaç)
- [x] Savaş oynatma + LocalSimSource (createBattleEngine, ara değerleme ile 10 Hz → akıcı çizim) — PR 4
- [x] Colyseus istemci bağlantısı (oda kodu, misafir girişi, ServerSource) — PR 5
- [x] Yeniden bağlanma (istemci) — PR 8

### C — server

- [x] Docker + Prisma migrate (Player, OwnedChampion, Village, Match) + seed
- [x] Misafir girişi (cihaz kimliği)
- [x] Oda kodu ile oda açma/katılma, kadro doğrulama
- [x] Aşama döngüsü ve zamanlayıcılar (tanıtım, yerleşim, savaş, sonuç)
- [x] 20 tick/sn sunucu döngüsü (gerçek motorla), 10 Hz durum, battleEvents, maç kaydı
- [x] Bağlantı kopması: 30 sn yeniden bağlanma, iki oyuncu da koparsa savaşı bitirip kaydetme
- [x] Şampiyon kilidi: başlangıç altını, `POST /champions/unlock`, `ENFORCE_CHAMPION_LOCKS`
- [x] Görsel pipeline görev tanımı: `assets/CODEX_TASK.md`
- [x] Görsel pipeline (Codex): Blender headless render script'i, 1 şampiyon örnek çıktısı (barbar, PR #23)
- [x] Okçu, dev, goblin ve büyücü için 110’ar karelik atlaslar ve takım maskeleri
- [x] Çim, kuru ot ve toprak (512×512), 17 karelik süs atlası ve iki takımlı döşeme kontrolü

## Blok 2 (saat 10-20)

**Hedef:** tam döngü.

**Roller (rotasyon yerine):**

- Kutay: geçiş ve baskın ekranı (client)
- Badu: köy ekranı (client) + sim sorumluluğu
- Burak: Railway yayını ve baskın doğrulaması (server)

### A — sim

- [x] Geçiş (iyileşme + geri dönme): `transition` (`TransitionFn`)
- [x] Köy doğrulama `validateVillage` + balance yapı boyutları (`size`) ve `village.maxDefenses` (merge edildi, PR #29)
- [x] Baskın simülasyonu: slot bırakma, yapılar, savunma saldırıları, havan gecikmesi (merge edildi, PR #33)
- [x] Sancak emirleri (2 hak, geçersiz emir hak tüketmez), geri çekilme (merge edildi, PR #34)
- [x] Ganimet ve fetih (belediye) olayları; dev ve goblin baskın davranışları (merge edildi, PR #36)

### B — client

- [x] Baskın sahnesi, antrenman (yerel sim): döndürülmüş köy (`VillageView`), slot bırakma, savunma efektleri, Baskın Sonucu — Kutay, feat/client-baskin
- [x] Baskın: sancak, geri çekilme, canlı ganimet sayacı — Kutay, feat/client-baskin-online
- [x] Geçiş + baskın online akışı (`transition`, `raidDecision`, `raidStart`, `raidSubmit`, `report`) ve rapor ekranı — Kutay, feat/client-baskin-online (PR açık, iki pencereyle denenmeli)
- [x] Savunan bekleme ekranında Geç (oda arkada açık), rapor bildirimi, arkada kendi köyü, savunan rapor düzeni — Kutay, feat/client-baskin-gec (iki pencereyle denenmeli)
- [x] Prova düzeltmeleri: tekrardan sonra canlı baskın, rapor beklemesi, eski bildirim, iptal sonrası hata (2 ve 4 provadan sonra, B-client.md) — Kutay, feat/client-prova-duzeltme
- [x] Meteor hedefleme ve efekti — PR 6 (iki bilgisayarda online denendi)
- [x] Kadro menüde ve localStorage'da; oda akışında kadro ekranı yok — PR 6
- [x] Geçiş ekranı, antrenman (sim `transition`) — Kutay, feat/client-baskin
- [x] Gerçek sprite'lar — PR 7 asset yükleyici (atlas yükleme, 5 yön + aynalama, takım rengi maskesi)
- [x] Kalabalıkta okunurluk (istemci): ölçek 0.8, ayak gölgesi + halka, kontur, id'ye göre parlaklık/animasyon kayması, derinlik gölgesi — PR 9

### C — server

- [x] Gerçek motoru bağlama (BattleEngine)
- [x] Ekonomi: zafer/yenilgi ödülü, `report` mesajı
- [x] Geçiş: `transition` mesajı, `raidDecision`
- [x] Baskın ekonomisi: ganimet, %20 transfer, %5 sınırı, fetih bonusu (hesap + DB)
- [x] Baskın ekonomisini odaya bağlama (`startRaid`, rapor)
- [x] Baskın doğrulama (komutlarla yeniden simülasyon) ve kayıt
- [x] Baskında geri bağlanan saldırana `raidStart`'ı yeniden yollama
- [x] Gerçek motorla ganimetli uçtan uca baskın testi
- [x] Savunan baskın ortasında ayrılınca ödeme testi (bellekte ve Postgres)
- [x] Raporda baskın tekrarı: `report.replay` (shared + server)
- [x] Köy kaydı (savunmacı yerleşimi): `PUT /me/village`, geçersiz kayıtlı köyü sıfırlama

## Blok 3 (saat 20-30)

- [x] Android uygulama görselleri — kare ikon, uyarlanabilir ikon katmanları ve açılış ekranı
- [x] Ortak efekt atlası — ok, ok izi, büyü topu ve vuruş kıvılcımı
- [x] Arayüz görselleri (Codex) — iki boyutta MicroWars logosu, 6 ikon ve 6 saydam oyuncu avatarı (96×96)
- [x] Köy ekranı (bakiye, savunma taşıma, şampiyon kilidi açma, savunma yükseltme) — Badu (`village/VillageView` ortak)
  - [x] 1. PR iskelet (salt okunur): Menü → Köyüm, bakiye + köy görünümü, yapı paneli yer tutucusu — Badu, feat/client-koy-iskelet (merge edildi, PR #68)
  - [x] 2. PR savunma taşıma: sürükle-bırak, Geri Al / Sıfırla / Kaydet (`PUT /me/village`), istemcide `validateVillage` — Badu, feat/client-koy-tasima (merge edildi, PR #72)
  - [x] 3. PR savunma yükseltme: panelde seviye, stat farkı ve odun bedeli, Yükselt (`POST /me/village/upgrade`), seviye rozeti, süslerin taşımadan sonra yeniden çizimi — Badu, feat/client-koy-yukseltme (merge edildi, PR #74)
  - [x] 4. PR şampiyon kilidi: Şampiyonlar sekmesi (`POST /champions/unlock`), açık şampiyon deposu, Kadro'da kilitli şampiyon seçilemez, Menü'de kilitli kadro uyarısı — Badu, feat/client-koy-kilit (PR açık)
- [x] Railway yayını + baskın doğrulamasının uçtan uca denenmesi — Burak
- [x] Savunma yükseltme ucu (server): `POST /me/village/upgrade`
- [x] Havanın kaldırılması (server): eski köylerin geçişi, havan için 400 (balance değişikliği A'da)
- [x] Yayın hazırlığı (server): Dockerfile, açılışta migration, ortam denetimi, CORS kısıtı, `docs/deploy.md`
- [x] Hile önlemleri (server): IP bazlı istek sınırları (429 `rateLimited`), baskın ve yükseltme denetimi
- [x] CI: Postgres servisi, depo testleri CI'da koşar
- [x] Karakterler için ortak altyapı (#108): özel hedef seçimi, birim başına sayaç/süre, `skill` olayı (shared + sim + server) — Badu, feat/sim-karakter-altyapi (PR açık, Kutay ve Burak onayı bekleniyor)
- [ ] Yeni şampiyonlar (15 hedefi) — balance.json + sprite
- [x] Denge aracı (A): sim CLI `denge` (toplu meydan, meteor etkisi, baskın raporu) (merge edildi, PR #38)
- [x] aoe yan hedef hasar oranı `splashDamageRatio` (shared + sim; merge edildi, PR #42)
- [x] Denge aracı akıllı bırakma seçeneği `--akilli` (merge edildi, PR #46)
- [x] Birim aralığı `unitRadius` 0.3 → 0.42 (A, merge edildi, PR #52)
- [x] Grup dizilişi `groupFormation` sim'den dışa açık (istemci yerleştirme önizlemesi için)
- [x] Havan köyden çıktı (`maxDefenses.havan` 0), varsayılan köyde 2. okçu kulesi `okcu_kulesi_2` (15,10), şampiyon hızları ×1.3 — Badu (shared + sim, merge edildi, PR #62; server #60)
- [x] Meteor gecikmesi 2 → 1.5 sn (katkı +7.0 puan) — Badu (shared, feat/balance-meteor-gecikme)
- [x] Online savaşta menzilli vuruşlar: `battleEvents`'e `damage`, yalnız ranged/aoe (shared + server, PR #80)
- [x] Denge: okçu kulesi hasarı 40 → 50, barbar ve okçu hızı 1.3 → 1.5 (shared, PR #77)
- [ ] Denge turu
- [x] Efekt ve ses (istemci): WebAudio sesleri, ses aç/kapa, havuzlu vuruş efektleri, sonuç animasyonu — Kutay, feat/client-ses-efekt (merge edildi, PR #73)
- [x] Baskını tekrar izleme (istemci): rapor ve antrenman sonucunda Tekrar İzle, 1x/2x, Baştan, Kapat — Kutay, feat/client-replay (merge edildi, PR #75)
- [x] Karakter sesleri, meteor ve bina yıkılması sesi/görüntüsü, sınırlayıcı, tek sarsıntı, ?sestest=1 — Kutay, feat/client-carpma (merge edildi, PR #79)
- [x] Ses dosyaları (`public/assets/sounds/`, yoksa sentez), savaş atmosferi (war_horn, battle_loop), savaş boyunca nidalar, goblin/dev ayak sesi hatası, menüde ses kaynağı — Kutay, feat/client-ses-dosya (PR #81 açık)
- [x] Uçan ok ve büyü topu (efekt atlası, online dahil), savaş üst şeridi can barları, arayüz görselleri (logo, altın/odun, sancak, meteor, ses), Türkçe adlar — Kutay, feat/client-gorsel (PR açık, önce #81)
- [x] Büyücü vuruşu: top varınca hasar alan tüm birimler parlar — Burak (Kutay'ın yerine), feat/client-buyucu-vurus
- [x] Büyücü atışı: mavi alev topu ve patlama, düz uçuş, atış başına tek top, animasyonla eş zamanlı — Burak (Kutay'ın yerine), feat/client-mavi-ates
- [x] Hata: online'da saldıranın ekranı boş kalıyor, baskın açılmıyor — Burak (Kutay'ın onayıyla), feat/client-baskin-bos-ekran
- [x] Ses sadeleştirme: en fazla 7 ses, seyrek nida, kısık atmosfer ve adımlar — Burak, feat/client-ses-sade (PR açık)
- [x] Hızlı maç (rastgele eşleşme): server + Menü butonu ve bekleme ekranı — Burak (Kutay'ın onayıyla), feat/server-hizli-mac
- [x] Sunucu yayını: Railway (sunucu + Postgres)
- [x] Yayında şampiyon kilidi açık: `ENFORCE_CHAMPION_LOCKS=true` (`/health` ve `pnpm smoke` canlıda geçti) — Burak
- [x] Sunum hesabını sıfırlama aracı (`pnpm demo:reset`, Codex) — Burak, feat/server-demo-reset
- [x] Hata: baskında sayfa yenileyen saldıran "Rapor bekleniyor"da kalıyor — Burak, feat/server-baskin-f5 (PR açık)
- [x] Web yayını: https://microwarsclient-production.up.railway.app
- [x] Sunum görselleri (Codex): açılış, döngü, mimari, kapanış (`docs/sunum/`)
- [x] Yerleşimde yakınlaştırma: iki parmak, fare tekerleği, çift dokunuş — Burak (Kutay'a bildirildi), feat/client-yerlesim-zoom
- [x] Yerleşimde dokunma: daire alan, en yakın grup, parmağın üstünde sürükleme, 44 px butonlar — Burak, feat/client-yerlesim-dokunma
- [x] Köy ekranında kamera (zoom, kaydırma), Yerleşim'de sağ tıkla kaydırma — Burak (Badu onaylı), feat/client-koy-kamera, PR #107; telefonda deneme kaldı
- [x] Capacitor APK — Badu, feat/client-apk (PR açık; debug APK; sunucu CORS `https://localhost` Burak'ta)
- [ ] Kalkancı (#115) — Burak, feat/sim-kalkanci
  - [x] Koruma hedeflemesi (`guardAllies`), `balance.json` kaydı (draft PR, #119'a bağlı, 3 onay gerekli)
  - [ ] Daireyle deneme maçı, meteor kısmı, sprite
