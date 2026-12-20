# HANDOFF — Parça B: client (apps/client)

> Her görev sonunda güncellenir. Devralan kişi önce bunu, sonra `apps/client/CLAUDE.md` ve PROJECT.md'yi okur.

**Son güncelleme:** 2026-12-20, mermiler, savaş üst şeridi, arayüz görselleri, Türkçe adlar (feat/client-gorsel, önce #81); ses dosyaları, atmosfer, ayak sesi hatası (feat/client-ses-dosya); karakter sesleri, meteor ve bina yıkılması (feat/client-carpma); baskını tekrar izleme (feat/client-replay); ses ve vuruş efektleri, sonuç animasyonu (feat/client-ses-efekt); köy ekranı şampiyon kilidi (feat/client-koy-kilit, Badu + Claude); savunma yükseltme (feat/client-koy-yukseltme, Badu + Claude); savunma taşıma (feat/client-koy-tasima); sancak, geri çekilme, canlı ganimet, online geçiş + baskın + rapor (feat/client-baskin-online); doğal zemin, ızgara, yerleşim kamerası, gerçek diziliş (feat/client-zemin), KutaySerhat + Claude

## 5 dakikada durum

Meydan savaşı uçtan uca çalışıyor: Menü → (Oda aç / Kodla katıl / Antrenman) → Tanıtım → Yerleşim → Savaş → Sonuç. Online'da sahneyi sunucunun `phase`'i sürer; antrenmanda sim tarayıcıda çalışır. Kazanınca Geçiş → Baskın; antrenmanda Baskın Sonucu, online'da sunucunun raporu (Sonuç ekranı). Online'da kaybeden "Rakip karar veriyor" / "Rakip köyüne saldırıyor" bekleme ekranını görür. Köy ekranı: savunmalar sürüklenip kaydediliyor (`PUT /me/village`) ve odunla yükseltiliyor (`POST /me/village/upgrade`); Şampiyonlar sekmesinde altınla kilit açılıyor (`POST /champions/unlock`). Kadro kilitli şampiyonu seçtirmiyor; Menü, kilitli şampiyonlu kadroyla odaya sokmuyor.

## Bitenler

- **Kutay'a not, Hızlı Maç** (Burak, feat/server-hizli-mac): Menü'de yeni buton; Oda Aç ve Kodla Katıl aynı satıra geçti. `MatchIntent` `quick` → `connectMatch` `joinOrCreate` (`mode: 'quick'`), Lobby "Rakip aranıyor…" + Vazgeç (kod gösterilmez; sayfa yenilenince `MatchMemory.quick` ile aynı ekran). 60 sn'de sunucudan `noOpponent` gelirse odadan çıkılır, ErrorScene "Rakip bulunamadı." gösterir.
- **Hız sınırı** (`net/errors.ts` `isRateLimited`, `RateLimitError`): sunucu 429 / `rateLimited` dönerse menü, oda açma/katılma ve köy ekranı "Çok hızlı denedin, birkaç saniye bekle." gösterir. 429'da oturum yenilenmez.
- **Akış ve UI** (`flow/`, `scenes/`, `ui/`): sahne zinciri, `PhaseScene` iskeleti (başlık, sayaç, İleri), Kadro ekranı yalnız Menü'den, kadro localStorage'da (`flow/savedSquad.ts`). Renkler bakış açısına göre: kendi mavi/yeşil, rakip kırmızı (`ui/side.ts`).
- **İzometrik arena** (`iso/`): 2:1 izdüşüm, takım 1 için alan çevrilir (her oyuncu kendi yarısını altta görür). Arena ölçüsü balance.arenas'tan, ekranda x 128-1152, y 64-576 kutusuna oturur.
- **Yerleşim** (`placement/`, `PlacementScene`): karttan sürükle, Böl / basılı tut ile bölme, Geri Al, Hazır.
- **Savaş** (`battle/`): `BattleSource` arayüzü; `LocalSimSource` (antrenman) ve `ServerSource` (online). `FrameBuffer` bir kare geriden lerp ile çizer. Alt şeritte slot sayıları + can oranı, ortada Meteor butonu (sürükle-bırak hedefleme, `MeteorView`).
- **Online** (`net/`): Colyseus 0.18 SDK, misafir girişi, oda kodu. Yeniden bağlanma ve sayfa yenilenince maça dönüş (`net/resumeStore.ts`, `StatusScene` bandı).
- **Sprite'lar** (`sprites/`): Boot, balance'taki her şampiyon için `public/assets/champions/<id>/` atlasını dener; yoksa birim daire görünür. Yeni şampiyon = yalnızca dosya koymak. 5 yön + aynalama, takım rengi maskesi.
- **Geçiş** (`TransitionScene`, `raid/transitionSummary.ts`): yalnız antrenmanda, kazanınca. Sim'in `transition` sonucu: slot başına sağ kalan + dönen, can çubuğu. `timings.transitionSeconds` sayacı bitince baskın; Vazgeç → Sonuç. Kaybedince doğrudan Sonuç (`BattleScene.next`).
- **Köy görünümü** (`village/`, Köy ekranı da kullanacak): köy döndürülür, köy (x, y) → görünüm (y, köyGenişliği - x) (`village/projection.ts`, testli). Giriş şeridi sol altta, saldırı sağ üste. Aynı `ARENA_BOX`'a sığar. `VillageView` zemin + şerit (sürüklerken parlar) + `StructureView`; yapılar sahnede ayrı nesne, birimlerle ekranY'ye göre sıralanır. Sprite `public/assets/structures/<id>/` (intact, destroyed, attack; taban merkezi 0.5, 0.75; ölçek yarım karo / 16), yoksa renkli kutu. Boyut balance `size`.
- **Baskın** (`RaidScene`, `raid/RaidSource.ts`, `raid/raid.ts`): `createRaidEngine` 50 ms sabit adım (LocalSimSource'un biriktiricisi), `FrameBuffer` (yapılar `structures()` ile ulaşılan kareden). Köy `createDefaultVillage`. Alt çubukta 5 slot kartı, karttan şeride sürükle-bırak (`raidDrop`, bir sonraki tick); şerit dışı → kart geri döner; her slot bir kez. Kule atışında iz + attack animasyonu; havan isabet anında patlama (sim atış anını olay olarak vermiyor). `RaidSource.commands` tüm komutları tutar (online `raidSubmit` için hazır).
- **Sancak** (`RaidScene`, `raid/raid.ts` `orderAccepted`, `structureAt`): sahadaki slotun kartına dokun (seçilir, çerçeve parlar), sonra yapıya veya zemine dokun → `raidOrder`. Kalan hak alt çubuk solunda, hedefte bayrak (yapı yıkılınca / slot tükenince kalkar), zemine emirde "Yolda saldırmaz" notu.
- **Kabul edilen komutlar** (`RaidSource`): `drop`/`order`/`retreat` boolean döner; yalnızca motorun kabul edeceği komut (sim kuralının aynası, son kareye göre; komut bir sonraki tick'te o durumla değerlendirilir) kuyruğa girer, hak düşer ve kaydedilir. `finishNow()` kalan adımları çizmeden işletir.
- **Geri Çekil** (alt çubuk sağı): onay penceresi → `raidRetreat`; ganimet korunur.
- **Canlı ganimet** (`raid/lootTally.ts`): `loot` olaylarından üst çubukta altın/odun, yapının üstünde +sayı (yapı başına en sık 400 ms). Bitişte sayaç `RaidResult.loot`'a eşitlenir.
- **Online geçiş/baskın/rapor** (`flow/onlinePhase.ts`, `net/OnlineMatch.ts`, `WaitingScene`): sahne aşama + rol (state.winner) ile seçilir. Savaş sahnesi geçişe kendi geçer (kazanan Geçiş, kaybeden Bekleme). Geçişte butonlar `raidDecision`, süre dolunca kararı sunucu verir. Baskın aşamasında saldıran `raidStart`'ı bekler, gelince `RaidScene` girdiyi değiştirmeden motora verir; aynı girdi tekrar gelirse (SDK yeniden bağlanması) yok sayılır. Bitince bir kez `raidSubmit { commands }` (`net/raidSubmit.ts`: 4 KB sınırı, `invalidRaidCommands`'ta süre varsa bir kez yeniden). `phaseEndsAt - 2 sn`'de `setTimeout` (`raid/deadline.ts`, sekme arkadayken de çalışır) baskın sürüyorsa `finishNow` + gönderim. `report` → Sonuç ekranında rapor satırları (`raid/report.ts`); yeniden bağlanma anahtarı artık `report`'ta silinir. Baskında sayfayı yenileyen saldıran "Rapor bekleniyor" görür; `raidStart` gelirse baskın baştan açılır.
- **Savunanın beklemesi** (feat/client-baskin-gec): "Rakip karar veriyor" / "Rakip köyüne saldırıyor" ekranında arkada oyuncunun kendi köyü (`fetchVillageScreen`; gelmezse sade arka plan). **Geç** → Menü; `OnlineMatch.sendToBackground()` odayı ve dönüş anahtarını korur, bundan sonra maç sahne/oturum değiştirmez, bant göstermez (`leaveMatchUnlessBackground` Menü'de). Rapor gelince `flow/raidNotice` → StatusScene üstte bildirim (`defenderNoticeText`), dokununca o maçın oturumuyla Sonuç açılır, 8 sn'de kapanır; oda kapatılır. Yeni oda aç/katıl `connectMatch` içinde eski odadan çıkar. Rapor ekranında savunana kayıp büyük başlık, meydan ödülü, Net satırı (`netResources`, kaynak başına işaretli), en altta Köyümü Güçlendir (önce `leaveMatch`, sonra Köy) ve Menü (`defenderReport`).
- **Ses** (`audio/`): tek yönetici `SoundManager` (`sound.play(id)`), sesler WebAudio ile kodda üretilir (`recipes.ts`, dosya yok). İlk dokunuş/tuşta açılır; WebAudio yoksa veya hata verirse sessiz devam. `SoundLimiter` (saf, testli): ses başına pencere sınırı + en fazla 12 eşzamanlı ses, ±cent perde farkı. Vuruş sesi kare canının düşüşünden (`HpDropWatcher`; online'da hasar olayı yok). Tercih localStorage `microwars.soundMuted` (erişilemezse varsayılan açık). Phaser sesi kapalı (`audio.noAudio`). Ses butonu `ui/SoundToggle`, StatusScene'de sağ üstte (sayacın sağında; Köy ekranında kaynak yazısı yüzünden üst şeridin altında).
- **Karakter sesleri** (feat/client-carpma): `audio/championSounds.ts` tek tablo (championId → profil; tabloda yoksa `BEHAVIOR_SOUNDS`): atış (okçu ıslık, büyücü yükselen büyü) ve dev vuruşu saldırı animasyonunun `ANIM_CUES.attack` karesinden, adım (dev gümbürtü + 1 px titreme, goblin pıtırtı) yürümenin yere basma karelerinden (`UnitView.onCue`; sprite yoksa zamanla) — online savaşta da çalışır. İsabet sesi (ok tok, büyü yankılı) yalnız kaynağı belli `damage` olayında (yerel sim; online savaşta sunucu menzilli hasarı yollar, #80). Hücum nidası grup başına (`audio/charge.ts`, testli): slot yürümeye başlayınca bir, en yakın düşmana menzil + 3 birim yaklaşınca (en az 1.5 sn sonra) bir daha. Nidalar formant sentezi (`VoiceLayer`: 3-4 testere sesi, perde/zaman farkı, nefes). Tarifler `audio/recipes.ts` + `audio/characterRecipes.ts`.
- **Ses motoru**: öncelik (`Priority`: adım < atış/vuruş < nida < major); kalabalıkta önce adımlar kısılır (`SoundLimiter`), major (meteor, bina, arayüz) her zaman çalar ve kısılmaz. Sol-sağ dağılım (`panAt`, en fazla ±0.6), yankı, ana yolda compressor, `sound.duck(ms, gain)`. `SoundManager.test.ts` sahte WebAudio ile her tarifi çalar.
- **Meteor ve bina** (`effects/impactConfig.ts` tek dosya: tarifler + görsel değerler): meteor ıslığı gecikmeye esnetilir ve giderek yükselir; çarpmadan 120 ms önce diğer sesler 400 ms kısılır (`MeteorView` `impactSoon`); çarpma 3 katman (bas 80→35 Hz, çatlama, 1.5 sn gümbürtü); görüntü: 450 ms sönen sarsıntı, ≤80 ms beyaz parlama (alfa ≤0.35), şok halkası, toz, taşlar, 4.5 sn yanık izi. Bina: çatırtı + çöküş + moloz, toz bulutu ve 250 ms sarsıntı, şiddet taban alanıyla (`collapseIntensity`, belediye 1). Sarsıntı `Shaker` (`ShakeArbiter`: toplanmaz, en güçlüsü geçerli); savaşta UI ayrı kamerada, baskında UI kapsayıcısı ters kaydırılır (şeritler sarsılmaz). "Hareketi azalt" açıksa sarsıntı ve parlama yok.
- **Ses üretimi** (`scripts/generate-sounds.mjs`): ElevenLabs Sound Effects API (`eleven_text_to_sound_v3`, mp3 44.1 kHz 128 kbps). Ses tablosu dosyanın başında; var olanı atlar, `--only <ad> --force` tek sesi yeniden üretir, `--dry` maliyet. Süre elle, saniye başı 40 kredi, 3500 üstünde durur. Çalıştırma: `node --env-file=.env scripts/generate-sounds.mjs` (anahtar kök `.env` `ELEVENLABS_API_KEY`, VITE_ öneki yok, istemciye girmez). 17 dosya üretildi (0.77 MB, hesap sayacı 958 kredi); `/v1/user/subscription` sayacı gecikmeli güncellendiği için script anında 0 gösterebilir.
- **Ses testi**: geliştirmede `?sestest=1` → her ses tek tek (konum sol/orta/sağ, kısma, bina küçük/büyük); etikette `[dosya]` / `[sentez]` (döngüde `[yok]`), döngüler aç/kapa; birden çok çeşidi olan sesin her çeşidi ayrı buton (`playVariant`), ilk dokunuştan sonra altında ham düzey (dBFS) ve eşitleme kazancı (×).
- **Ses dosyaları** (feat/client-ses-dosya, `audio/fileSounds.ts`): `public/assets/sounds/<ad>.mp3` (+ `<ad>_2`, `<ad>_3`, rastgele) varsa o, yoksa aynı SoundId'nin sentezi. Adlar → ses: arrow_shot, arrow_hit, magic_cast, magic_hit, barbar_charge, goblin_charge, dev_step, dev_roar (yeni `giantRoar`, dev nidası), war_horn (`battleStart`), meteor_fall, meteor_impact, collapse; döngüler goblin_run, battle_loop. `hit` ve `giantHit` bilerek sentez. Boot'ta indirilir (Vite'ın HTML yedeği `content-type` ile elenir), ilk dokunuşta çözülür; baştaki sessizlik (~-40 dB) atlanır, RMS 0.12'ye eşitlenir × `FILE_LEVEL`. meteor_fall çarpma anında bitecek şekilde hizalanır (`alignEnd`). Menü sağ altta soluk "Sesler: elevenlabs.io".
- **Atmosfer** (`audio/atmosphere.ts`, `CombatFeedback`): savaş ve baskın başında war_horn (`battleStart`); savaş ve baskında kısık battle_loop (`sound.setLoop`), yaşayan (baskında + ayakta yapı) en kalabalık andan azaldıkça kısılır, bitişte (`feedback.end()`, sonuç veya sahne kapanışı) 2.5 sn'de susar. Dosya yoksa sessiz.
- **Nidalar**: ilk hücum nidalarına ek olarak savaş boyunca 4-7 sn'de bir yaşayan gruplardan biri (`ShoutScheduler`); tüm nidalar aynı anda en fazla iki.
- **Ayak sesi hatası**: goblin/dev adımı `Priority.step` idi; sınırlayıcı bu önceliğe eşzamanlı sesin %40'ını (12 × 0.4 = 4.8) veriyor, savaşta vuruş/atış/ölüm/yankılı büyü sesleriyle bu hep dolu olduğu için adımlar hep reddediliyordu. Ayrıca dev adımı 40-70 Hz'di (dizüstü/telefon hoparlörü çalamaz), goblin adımı 30 ms / 0.04 ile çok kısıktı. Düzeltme: `giantStep` → `Priority.charge` + 180→110 Hz katman, `goblinStep` → `combat` + iki kat düzey; goblin_run dosyası varsa yürüyen her goblin grubuna (takım + slot) bir döngü (sınırlayıcıdan geçmez, grubun ortasında sol-sağ), o zaman adım sentezi çalmaz.
- **Vuruş efektleri** (`effects/`): `HitEffects` havuzlu ve üst sınırlı (`Pool`, testli): kıvılcım (can düşüşü), toz (ölüm), toz bulutu + hafif sarsıntı (yapı yıkılınca), büyücü halkası ve okçu izi. Halka/iz yalnız kaynağı belli `damage` olayından (`attackCues`): antrenman, baskın ve online savaş (#80 menzilli `damage` yollar). Efekt atlası varsa iz yerine uçan ok / büyü topu (aşağıda). `CombatFeedback` savaş ve baskın sahnesinde ortak.
- **Mermiler** (feat/client-gorsel, `effects/flight.ts` saf + testli, `HitEffects.projectile`): `public/assets/effects/effects.json` (Boot'ta `sprites/effectSprites.ts`, doğrulama `effectAtlas.ts`). Okçu `damage` → ok, büyücü → büyü topu; kaynaktan hedefe 180 ms, hafif yay (mesafe × 0.15, en fazla 40 px), ok uçuş yönüne döner, arkada `arrow_trail` (büyüde mor tonlu), varınca `hit_spark` (büyüde halka da varışta). Ölçek tek sabit `FLIGHT.scale` (1.5). Havuz 32 mermi + 32 kıvılcım, dolarsa atlanır. Kule oku da aynı (`RaidScene`, namludan). Atlas yoksa eski çizgi/halka. Yalnız görsel: hasar/can kare ve olaydaki anda.
- **Kutay'a not, büyücü vuruşu** (Burak, feat/client-buyucu-vurus): top, `hit_spark` ve can düşünce parlama zaten vardı; eklenen: top varınca o atıştan hasar alan **tüm** birimler 120 ms yeniden parlar (`AttackCue.targetIds` → `CombatFeedbackOptions.flashUnit` → `UnitView.flashHit`; antrenman ve online aynı `BattleScene` yolu).
- **Büyücü atışı** (Burak, feat/client-mavi-ates): `blue_fireball` düz çizgide uçar (`orbFlightMs`, 100-250 ms), varınca `blue_burst` + hasar alanların parlaması; can düşüşünün anlık parlaması/kıvılcımı varışa kadar bekler (`CombatFeedback.prepare`). `magic_orb` atlasta duruyor, kullanılmıyor.
- Büyücünün saldırı animasyonu artık sürekli dönmez, her gerçek atışta (hasar olayı) bir kez oynar (`battle/castCycle.ts`); atış sesi de animasyondan değil olaydan. Can ve ölüm sim anında işlenir, top en fazla 250 ms sonra varır.
  Tarayıcıda gözle denenmedi. Top, olay sırasındaki ilk kurbana (küçük id) gider; asıl hedef olayda işaretli olmadığı için alanın kenarındaki birime gidebilir, düzeltmek protokol/sim değişikliği ister.
- **Savaş üst şeridi**: "Meydan Savaşı" başlığı yok (`PhaseScene.heading` boşsa başlık çizilmez, `timerX()` ile sayaç yeri); solda kendi, sağda rakip can barı (değer `teamSummary.hpRatio`, slot oranlarının ortalaması), ortada büyük sayaç. Rakip barı sağdan 80 px içeride biter (ses butonu). Alttaki büyük barlar kaldırıldı, slot kartları duruyor.
- **Arayüz görselleri** (`ui/uiImages.ts`, `public/assets/ui/`): Menü logosu, sancak `banner`, Meteor butonunda `meteor` (kullanılamazken soluk), ses butonunda `sound_on/off` (Boot'tan önce kurulduğu için yükleme bitince `onUiImagesLoaded` ile yenilenir). Altın/odun: `ui/ResourceText` (Text gibi setText/setOrigin) sayıya bitişik "altın/odun" sözcüğünü ikonla değiştirir (`resourceSegments`, testli; "Altın yetmiyor" gibi cümleler yazı kalır): baskın ganimet sayacı ve +sayılar, Baskın Sonucu, rapor satırları (sayaç animasyonu `countUpResources` bunları da sayar), Köy üst bakiye, yükseltme bedeli, şampiyon bedeli. Dosya yoksa bugünkü yazı.
- **Ekran adları** (`ui/names.ts` `displayName`, testli): şampiyon ve yapı id'leri ekranda Türkçe (Barbar, Okçu, Dev, Goblin, Büyücü; Belediye, Altın Madeni, Oduncu, Okçu Kulesi, Havan, Barikat); tabloda yoksa baş harfi büyük id. Köy ekranının eski `STRUCTURE_LABELS` tablosu buraya taşındı.
- **Sonuç animasyonu** (`ui/resultFx.ts`, `ui/countUp.ts` testli): "Zafer!"/"Yenilgi" büyüyerek gelir, altın/odun sayıları sıfırdan sayar. Zafer/yenilgi sesi sonuç başına bir kez.
- **Tekrar izleme** (feat/client-replay, ses-efekt PR'ına dayanır): `RaidSource(..., { replay: commands })` komutları kendi tick'inde motora verir (sunucunun yeniden simülasyonu gibi), drop/order/retreat kapalı, `setSpeed(1|2)`; test: 1x ve 2x tekrar canlı `RaidResult` ile birebir aynı. `RaidScene` sahne verisi `{ replay: ReplayView }` (`raid/replay.ts`) ile salt izler: başlık "Tekrar", ganimet sayacı, sancak bayrakları `onCommands`'tan, alt çubukta Hız 1x/2x, Baştan (`scene.restart`), Kapat (`back` sahnesine). Hiçbir şey gönderilmez, oturum değişmez. Savunan bakışında yapılar kendi renginde tonlu, saldıranlar rakip renginde (`replayViewer`: meydanı kazanan saldırandır). Rapor ekranında "Tekrar İzle" yalnız `report.replay` varsa (önce `leaveMatch`, oda kapanınca hata ekranı açılmasın diye); antrenman Baskın Sonucunda yerel girdi + komutlarla.
- **Baskın Sonucu** (`RaidResultScene`): neden, yıkılan yapılar, toplam hasar, ham ganimet; Tekrar Oyna, Menü.
- **Doğal zemin** (`terrain/`): `plan.ts` (saf, testli) arena (kendi yarı grass, rakip dry, orta dirt; bakış açısına göre) ve köy (grass, şerit dirt) planı; sınırlar yumuşatılmış düzensiz çizgi, üstleri dirt_patch + tuft. Süsler `arenaId`'den tohumlu, dünya koordinatında (iki oyuncuda aynı yer), seyrek ve soluk; köyde yapı tabanlarının altına gelmez. `TerrainLayer.ts` sahne açılışında bir kez canvas dokuya çizer (2x çözünürlük, iso desen dönüşümü, süsler alana kırpılır). Dokular `public/assets/terrain/` (Boot'ta doğrulanıp yüklenir); biri eksikse eski karo zemin.
- **Izgara**: `ArenaView.setGrid('off' | 'faint' | 'strong')` yalnız kendi yarı; Yerleşimde soluk, sürüklerken belirgin, savaşta kapalı. `VillageView.showGrid(bool)` varsayılan kapalı (Köy ekranı için).
- **Yerleşim kamerası** (`iso/camera.ts`, testli): kendi yarıya ~1.45x, şeritlerle çakışmayacak kadar; girdi `screenToCamera` ile dünyaya çevrilir. Savaş açılışta aynı görünümden 600 ms'de tam görünüme açılır (`BattleScene.openView`).
- **Gerçek diziliş** (`placement/formation.ts`): `previewFormation` = sim `groupFormation` + sim'in `clampToArena` kırpması. Yerleşmiş gruplar, sürüklenen gölge (geçersizse kırmızı) ve soluk varsayılan önizleme küçük askerlerle (`addChampionFigure`, savaştaki ölçek); ad + sayı üstte. Test, savaşın ilk karesiyle sıra/slot/konumu karşılaştırır (fark ≤ bir tick'lik yürüme: sim birimleri kırpmadan oluşturur, kırpma her tick sonunda; kullanıcı kararıyla istemcide aynalandı, sim değişmedi).
- **Okunurluk** (`battle/unitLook.ts`): ölçek 0.8, ayak gölgesi + own/enemy halkası, yüklemede üretilen 1 px kontur, id'ye göre parlaklık ve animasyon kayması, derinlik gölgesi.

## Köy ekranı

- **1. PR, iskelet (salt okunur)** (Badu, feat/client-koy-iskelet): Menü → Köyüm → `villageScreen/VillageScene`. Misafir girişi + `GET /me` ve `GET /me/village` (`villageScreen/api.ts`, testli); ortada `VillageView`, üst şeritte altın/odun, sağda boş yapı paneli. Sunucuya ulaşılamazsa "Sunucuya bağlanılamadı" + Menü.
- **2. PR, savunma taşıma** (Badu, feat/client-koy-tasima): yapıya basınca seçilir (zeminde çerçeve, sağ panelde ad; sabit binada "Taşınamaz"). Yalnız savunmalar sürüklenir; taban tam sayı karolara oturur ve köy içine kırpılır, sürüklerken `VillageView.showGrid` açık. Taslak `villageScreen/draft.ts` (saf, testli): taşı, geri al, sıfırla, değişti mi, istemcide `validateVillage` (sahip olunan seviyeler kayıttan), PUT gövdesi. Geçersizken seçili (yoksa son taşınan) savunma kırmızı, alt çubukta sim'in nedeni. Ters izdüşüm `villageScreen/tilePick.ts` (`screenToVillage` + tutma kayması + karoya oturtma, testli).
- Alt çubuk: Geri Al, Sıfırla, Kaydet. Kaydet yalnız değişiklik varsa ve taslak geçerliyse açık, istek sürerken kapalı. `api.ts`: `requestJson` (GET/PUT/POST, hata gövdesi `{ code, message }`), `putVillage`, `saveVillage` (401'de misafir girişini yenileyip bir kez tekrar). 200 → taslak yeni kayıt; 400 → sunucu mesajı, taslak kalır.
- Değişiklik varken Menü'ye ilk basış "Kaydetmeden çık?", ikinci basış çıkar. Sol üst Menü köy yüklenince görünür (hata ekranında yalnız ortadaki).
- Yerleşim: köy kendi kutusunda (üst çubuk, alt çubuk ve panel arasındaki 2:1 alan); `VillageView` isteğe bağlı `box` alır (verilmezse ARENA_BOX, Baskın aynı), kamera dönüşümsüz. `StructureView.moveTo` / `setTint`, `VillageView.moveStructure` köy ekranı için eklendi.
- **3. PR, savunma yükseltme** (Badu, feat/client-koy-yukseltme): savunma seçiliyken sağ panelde ad, "Sv N/azami" (`upgrades.maxLevel`), bir sonraki seviyenin hasar/can farkı (shared `applyLevel`) ve bedeli (`upgradeCost`); hesap `villageScreen/upgrade.ts` (saf, testli). Yükselt butonu azami seviyede, kaynak yetmezken veya kaydedilmemiş taşıma varken kapalı, altında Türkçe neden. Basınca kayıt ve yükseltme ortak `busy` bayrağıyla yanıt gelene kadar her şey kapalı (çift istek iki seviye atlar). 200 → bakiye ve köy yanıttan, taslak yeni kayıt, "Yükseltildi"; hata kodları Türkçe (`upgradeErrorText`, bilinmeyen kodda sunucu mesajı). `api.ts`: `postUpgrade`, `upgradeDefense`; 401'de bir kez yenileme `withGuestRetry` (kayıtla ortak).
- Her savunmada seviye rozeti, taban köşesinde (Köy ekranı çizer, #82). Kullanılmayan `StructureView.setBadge` kaldırıldı.
- Zemin süsleri yapıların güncel konumuna göre: sürükleme bitince, geri al / sıfırla / kayıt sonrası konumlar değiştiyse `VillageView.redrawTerrain` zemini yeniden çizer (süs yerleri tohumdan, yalnız taban altındakiler değişir). Baskın çağırmaz, davranışı aynı.
- **4. PR, şampiyon kilidi** (Badu, feat/client-koy-kilit): sağ panelin üstünde "Yapılar" / "Şampiyonlar" sekmeleri (yapıya basınca Yapılar'a geçer). Şampiyonlar: balance'taki her şampiyon için görsel (yoksa daire), ad, `unlockCost` altın; açıksa "Açık", kilitliyse "Aç". Altın yetmezse buton kapalı, altında neden. Basınca ortak `busy` ile yanıt gelene kadar her şey kapalı; 200 → bakiye ve liste yanıttan, "<id>: Açıldı"; hata kodları Türkçe (`champions.ts` `unlockErrorText`), `alreadyUnlocked`'ta istemci de açık sayar. `api.ts`: `postUnlock`, `unlockChampion` (401'de bir kez yenileme), `fetchPlayer` (giriş + `GET /me`).
- **Açık şampiyon deposu** (`villageScreen/unlockStore.ts`, testli): istemcide tek yer. null = bilinmiyor (sunucuya ulaşılamadı), o durumda hiçbir şampiyon kilitli sayılmaz. Köy ekranı yüklenince ve kilit açınca yazar; Menü ve Kadro okur, bilinmiyorsa yükler (süren yükleme paylaşılır, 3 sn zaman aşımı, hata fırlatmaz).
- **Kadro**: kilitli şampiyon gri + kilit simgesi (`villageScreen/lockIcon.ts`), seçilemez, altında "Köyde aç". Kayıtlı kadrodaki kilitli şampiyon silinmez; slotta gri + kilit, üstte "Kadronda kilitli şampiyon var". Kaydet engellenmez (antrenmanda kısıt yok).
- **Varsayılan kadro** (`flow/savedSquad.ts` `defaultSquad`, testli): kayıt yoksa bedelsiz (`unlockCost` 0) şampiyonlar balance sırasıyla slotlara döngüsel (bugün barbar, okcu, goblin, barbar, okcu). Bedelsiz yoksa veya döngü `maxSameChampion`'ı aşarsa eski davranış (ilk `slotCount` şampiyon). Kayıtlı kadroya dokunulmaz.
- **Menü**: Oda Aç / Kodla Katıl'a basınca kayıtlı kadroda kilitli şampiyon varsa Kadro ekranı açılır (uyarı orada); kadro sessizce değiştirilmez. Antrenman kontrol edilmez. Liste bilinmiyorsa kontrol atlanır. Menü açılışta listeyi önceden yükler.
- Sınırlar: tarayıcıda sunucuyla henüz denenmedi. Sürüklerken yapının altında süs görünebilir (bırakınca düzelir). Şampiyonlar sekmesi 5 satıra göre (satır 100 px); şampiyon sayısı ~5'i geçerse kaydırma gerekir. Kayıtlı kadrosu olan oyuncuda kilitli şampiyon kalabilir; ilk Oda Aç onu Kadro'ya götürür. Kilit sunucuda yalnız `ENFORCE_CHAMPION_LOCKS` açıkken uygulanır; istemci her durumda kontrol eder.

## Sıradaki 3 iş

1. **Online baskını iki pencereyle dene** (PR feat/client-baskin-online): karar ver / vazgeç, sancak, geri çekil, sekmeyi baskında arka plana al (son anda gönderim), baskında yenile, iki raporu karşılaştır.
2. **Rapor ekranını güzelleştir**: şimdilik düz satırlar; yıkılan yapı türleri savunanda yok (köy yalnız saldırana gelir).
3. **Köy ekranı** (Badu; `village/VillageView` hazır) (TASKS Blok 3): bakiye, savunma taşıma, şampiyon kilidi açma, savunma yükseltme. HTTP uçları: `GET /me`, `GET/PUT /me/village`, `POST /me/village/upgrade`, `POST /champions/unlock`. Köy doğrulaması sim'de (`validateVillage`); kaydetmeden önce istemcide de çağır. Hepsi bitti (4 PR); kalan: tarayıcıda sunucuyla deneme.

## Bilinen sınırlar

- **Kutay için (2026-12-20, Burak + Claude):** online'da saldıranın ekranı boş kalıyordu. Aşama `raid` ile `raidStart` aynı karede gelince Bekleme ve Baskın birlikte açılıyor, Bekleme'nin köyü (#70) ortak zemin dokusunu (`terrain:village-ground`) silip çizimi çökertiyordu.
- Düzeltme `OnlineMatch.startScene`'de: aynı karede ikinci sahne istenirse ilki kapatılır (`OnlineMatch.test.ts`). `VillageView` aynı anda iki sahnede kullanılamaz; doku anahtarı ortaktır.
- Mermiler, üst şerit, ikonlar ve adlar tarayıcıda denenmedi (birim testleri + build). Sancak görseli takım rengini taşımaz (eski üçgen bayrak taşıyordu).
- Ses dosyaları, atmosfer ve döngüler tarayıcıda denenmedi (sahte WebAudio testi + build); dosya düzeyleri (`FILE_LEVEL`, `AMBIENCE`, `RUN_LOOP`) kulakla ayarlanmalı.
- Karakter sesleri ve meteor/bina efektleri tarayıcıda denenmedi (birim testleri + sahte WebAudio + build). Tetik kareleri (`ANIM_CUES`: saldırı %50, adım %0 ve %50) atlasa bakılmadan seçildi; `?sestest=1` ve oyunda dinlenip ayarlanmalı.
- Tekrar izleme tarayıcıda denenmedi (birim testleri + build). Online'da tekrar açılınca odadan çıkılır; Kapat rapora döner ama maça geri bağlanılmaz (maç zaten bitti).
- Ses ve efektler tarayıcıda kısa denenmeli (yalnız birim testleri + build).
- Online baskın tarayıcıda uçtan uca denenmedi (yalnız birim testleri). Baskında yenileyen saldıran baskına kalan sürede baştan başlar; süre yetmezse son anda kalan adımlar boş komutla işletilir.
- `RAID_SUBMIT_GRACE_MS` (5 sn) sunucudaki `RAID_SUBMIT_GRACE_SECONDS`'ın kopyası; sunucuda değişirse burası da değişmeli.
- Baskın Sonucu ham ganimeti gösterir (ekonomi sunucuda); antrenmanda kasaya yazılmaz.
- Havan atışı yalnızca isabette görünür (sim atış olayı vermiyor). Büyük yapılarda (belediye 4x4) derinlik taban merkezinden; köşede birim yanlış önde/arkada görünebilir.
- Kopukken gelen kendi 'cast' olayı kaçarsa o meteor hakkı istemcide düşmez (sim fazla komutu yok sayar, zararsız).
- Sayfa yenilenince saat farkı ölçülmez (fark 0 varsayılır); sahneyi sunucu değiştirdiği için zararsız.
- Can çubuğu oranı şampiyon seviyesini bilmez; seviye >1 gelince %100'ü geçebilir.
- Kilitli şampiyonlu kadroyla Menü odaya sokmaz; ancak liste yüklenemediyse (sunucuya ulaşılamadı, 3 sn zaman aşımı) kontrol atlanır ve `ENFORCE_CHAMPION_LOCKS` açıkken sunucu "kadro geçersiz" ile reddeder. Antrenmanda kısıt yok.
- Zemin dokusu ekran boyunun 2 katı canvas (2560x1440); mobilde bellek bakılmalı. Yerleşimdeki asker sayısı kadar sprite (en fazla kadro kapasitesi) her yenilemede yeniden kurulur.
- Bundle ~1.9 MB (Phaser); şimdilik sorun değil, Capacitor'da bakılacak.

## Nasıl çalıştırılır

```bash
pnpm install
cp .env.example .env          # VITE_SERVER_URL=ws://localhost:2567
docker compose up -d          # PostgreSQL (online için gerekli)
pnpm dev                      # client http://localhost:5173 + server :2567
```

- Yalnız istemci: `pnpm --filter @microwars/client dev`; kontroller `build` / `typecheck` / `test`.
- Antrenman (sunucusuz): Menü → Antrenman (geliştirmede her zaman, üretimde `?antrenman=1`).
- Geliştirme parametreleri: `?team=1` (takım 1 görünümü, antrenman), `?olcek=0.7` (sprite ölçeği), `?device=2` (ikinci oyuncu kimliği).

## İki pencereyle online deneme

1. `docker compose up -d` ve `pnpm dev` çalışsın; http://localhost:2567/health yanıt versin.
2. Pencere 1: http://localhost:5173 → Oda aç → ekrandaki kodu kopyala.
3. Pencere 2: http://localhost:5173/?device=2 → Kodla katıl → kodu gir. (Aynı tarayıcıda farklı kimlik için `?device=2` şart.)
4. İki pencerede yerleş → Hazır → savaş, meteor dene → Sonuç.
5. Yeniden bağlanma: savaşta bir pencereyi yenile (maça dönmeli) veya kapat (diğerinde "Rakibin bağlantısı koptu" bandı).
6. İki ayrı bilgisayar: sunucuyu tünelle aç (ör. `cloudflared tunnel --url http://localhost:2567`), kök `.env`'de `VITE_SERVER_URL=wss://<ad>.trycloudflare.com`.

## Android APK

Capacitor 6: makinedeki tek JDK Unity'nin JDK 17'si, Capacitor 7+ JDK 21 ister. Yapılandırma `apps/client/capacitor.config.json` (appId `com.triofantastico.microwars`, `androidScheme: https`); yerel proje `apps/client/android/` sürümlenir, derleme çıktıları `android/.gitignore`'da.

- Sunucu adresi: `apps/client/.env.android` (`wss://microwarsserver-production.up.railway.app`). `--mode android` derlemesi kök `.env`'i okumaz; web derlemesi değişmedi.
- Yatay kilit (`sensorLandscape`), tam ekran (`MainActivity` sistem çubuklarını gizler), INTERNET izni.
- İkon/açılış (`apps/client`'ta): `pnpm dlx @capacitor/assets generate --android --assetPath ../../assets/app-icon`. Çıktı `android/app/src/main/res`'e yazılır ve sürümlenir.
- SDK: Unity'nin salt okunur SDK'sı (yalnız build-tools 36.0.0); `android/build.gradle` tüm modülleri bu sürüme sabitler.
- Sunucu: Capacitor kökeni `https://localhost` sunucunun `CLIENT_ORIGIN` listesinde olmalı (`apps/server/src/cors.ts`).
- `apps/client/android` ESLint ve Prettier'dan hariç (üretilen dosyalar).

Derleme (PowerShell; değişkenler yalnız o oturum için):

```powershell
$u = 'C:\Program Files\Unity\Hub\Editor\6000.3.28f1\Editor\Data\PlaybackEngines\AndroidPlayer'
$env:ANDROID_HOME = "$u\SDK"; $env:JAVA_HOME = "$u\OpenJDK"
cd apps/client
pnpm apk   # vite build --mode android + cap sync android + gradlew.bat assembleDebug
```

Çıktı: `apps/client/android/app/build/outputs/apk/debug/app-debug.apk` (~5 MB). Yalnız web kodu değiştiyse `pnpm apk` yeniden çalıştırılır.

## Önemli kararlar (değiştirmeden önce oku)

- Phaser 4 (4.3): Phaser 3 örnekleri doğrulanmadan kullanılmaz. Çözünürlük 1280x720, `Scale.FIT`, `pixelArt: true`.
- İstemci oyun kuralı hesaplamaz; can, hasar, sonuç sim'den veya sunucudan. Oyun değerleri yalnızca balance.json'da; görsel sabitler (süre, ölçü) dosyanın başında adlandırılmış sabit.
- UI ayrı kamerada (`PhaseScene.ui` + `uiCamera`); yeni UI nesneleri `this.ui`'a, arena nesneleri `arenaView`'e eklenir ve UI kamerası onları `ignore` eder.
- Derinlik ekranY'den (`iso/depth.ts`); container çocukları depth'e göre kendiliğinden sıralanmaz → `arenaView.sort('depth')`.
- Sprite yükleme önce JSON'u fetch edip doğrular (Vite, olmayan dosyaya 200 + index.html döndürüyor).
- Can ve durum ara değerlenmez, ulaşılan kareden alınır; ölüm görseli `death` olayıyla başlar.
- Meteor butonu: 'cast' veya red gelmezse 3 sn sonra geri açılır (sim geçersiz komutu sessizce yok sayar).
- Sürükleme eşiği ekran pikseliyle (`scale.displayScale`), küçük ekranda bölme paneli açılabilsin diye.
- Online oda tek maçlık: Sonuç'ta Tekrar Oyna yalnızca antrenmanda.
- Grup gösterimi: sim dışa açık diziliş vermiyor; yerleşimde grup tek elips + "şampiyon sayı".
