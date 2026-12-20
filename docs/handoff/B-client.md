# HANDOFF — Parça B: client (apps/client)

> Her 10 saatin son saatinde ve her görev sonunda güncellenir. Rotasyonda devralan kişi önce bunu okur.

**Son güncelleme:** 2026-12-20, PR 9 (okunurluk), KutaySerhat + Claude

## Bitenler

- Kurulum: Phaser + Vite iskeleti.
- Sahne akışı: Boot → Menu (kadro + Kadroyu Değiştir / Oda aç / Kodla katıl / Antrenman) → Intro → Placement → Battle → Result. Kadro ekranı yalnızca Menü'den açılır (Kaydet / Vazgeç → Menü). Süreler balance.timings, kadro kuralları balance.squad. Oda kodu ekran tuş takımı + klavye.
- İzometrik arena (PR 2): `src/iso/` saf fonksiyonlar (`worldToScreen`/`screenToWorld` takım parametreli, `isInOwnHalf`/`zoneOf`, `depthFromScreenY`) + testler; `ArenaView` (karo zemin, kendi yarı takım renginde, rakip yarı koyu ton, tarafsız bant). Tanıtım/Yerleşim/Savaş aynı ArenaView'i kullanır. Tanıtımda kamera turu (1.8x kendi yarı → rakip yarı → 1x tam görünüm, toplam introSeconds).
- Yerleşim (PR 3): saf taslak `src/placement/draft.ts` (slot başına kalan, ekle/taşı/geri çek, Geri Al, `toPlacements`) + testler; `PlacementScene` (alt çubukta 5 slot kartı + Geri Al + Hazır; karttan sürükle = kalanların hepsi tek grup; kartın Böl butonu veya 350 ms basılı tut (<10 ekran px) = kartın üstünde bölme paneli (-/+/Yarısı; dışına basınca veya sürükleme bitince kapanır); yerleşmiş grup taşınır, alt çubuğa bırakılırsa slota döner; kendi yarıda yeşil / dışında kırmızı gölge; yerleşmeyenler `defaultPlacements` ile yarı saydam önizleme; üst solda rakibin 5 slotu). Hazır veya süre bitince `session.placements`'a yazılır, Savaş'a geçilir.
- Küçük düzeltmeler: rakip yarı rakip rengine daha belirgin, üst 64 / alt 144 px yarı saydam UI şeritleri, metinlerde PR numarası yok.
- Renkler bakış açısına göre (`src/ui/side.ts`, own/enemy): kendi taraf her zaman mavi birim + yeşil zemin, rakip kırmızı; `?team=1` aynı renkleri görür. Yerleşim ipucu ilk başarılı yerleştirmeden sonra gizlenir.
- Savaş (PR 4): `BattleSource` arayüzü (start/stop/onFrame/onEvents/onEnd, `frameIntervalMs`); `LocalSimSource` (`createBattleEngine`, rAF + 50 ms sabit adım biriktiricisi `fixedStep`, karede en fazla 5 adım; girdi `buildLocalMatchInput`: kendi kadro + yerleşim, rakip kadro + boş yerleşim, players takım sırasına göre). `FrameBuffer` (saf): çizim bir kare aralığı geriden, konum lerp, can/durum ulaşılan kareden, olaylar çizilen tick'e ulaşınca bir kez; 3 aralıktan fazla gerideyse atlar. `UnitView`: unitRadius dairesi, own/enemy halka, `championLook` (balance sırasıyla iç renk + baş harf, bilinmeyende varsayılan), hasarlıysa can çubuğu, beyaz parlama, attacking'de ileri atılma, ölüm olayında 300 ms küçülüp solma; derinlik her karede ekranY. Alt şerit: solda kendi, sağda rakip 5 slot (yaşayan sayısı) + can oranı çubuğu (`teamSummary`: slot oranlarının ortalaması, slot başlangıç canı ilk kareden `slotStartHp` ile saklanır). Sayaç tick'ten; onEnd → 1,5 sn → Sonuç. Sonuç: Zafer/Yenilgi, Türkçe bitiş nedeni (`endReasonText`; `tiebreak` ve bilinmeyen neden: "Tam eşitlik! Kazananı kura belirledi."), slot başına sağ kalan, Tekrar Oyna / Menü.
- Online (PR 5, `src/net/`): `@colyseus/sdk` 0.18.10 (sunucu Colyseus 0.18 / schema 5 ile uyumlu, 0.18 serisinin son sürümü). `serverEndpoints` VITE_SERVER_URL'den (ws/wss/http/https, sondaki / temizlenir) HTTP ve oda adresini üretir. `getDeviceId`: localStorage'da bir kez üretilir (randomUUID yoksa getRandomValues), geliştirmede `?device=2` ayrı kimlik. `guestLogin` POST /auth/guest. `connectMatch`: create(ROOM_NAME, { token, squad }) / joinById(kod, { token, squad }); hatalar `classifyJoinError` ile Türkçe. `OnlineMatch`: onStateChange → oturum (takım, rakip kadrosu, `phaseEndsAt` cihaz saatine çevrilmiş), yeni battleTick → `stateToFrame` → `ServerSource`; aşama değişince `sceneForPhase` ile sahne. `ServerSource` (100 ms) start'a kadar kare/olay/sonucu tamponlar. `ServerClock`: canlı görülen aşama değişiminde fark = phaseEndsAt − süre − şimdi.
- Akış: Oda aç → Lobby (büyük kod, Kopyala, Vazgeç). Katıl → kod → Lobby (bağlanıyor) → Tanıtım. Kadro menüdeki kayıtlı kadrodur; kimse rakibin kadro seçmesini beklemez. Online'da İleri yok, sayaç sahne değiştirmez. Yerleşim her değişiklikte `place` yollar (aynısı tekrar gitmez); Hazır = son `place` + `ready`, "Rakip bekleniyor". `invalidPlacement` kısa uyarı, `alreadyReady` sessiz. Savaş sunucu kaynağıyla; `battleResult` → Sonuç (online'da yalnızca Menü). Menü'ye her dönüş odadan çıkar. Hata ekranı (ErrorScene): ulaşılamadı, oda yok/dolu, kadro geçersiz, bağlantı koptu. Antrenman butonu yalnızca geliştirmede veya `?antrenman=1`.
- Meteor (PR 6): `BattleSource.castAbility(abilityId, x, y)` (dünya koordinatı) + `onAbilityRejected`. `LocalSimSource` komutu bir sonraki adımın tick'iyle (son kare + 1) ve oyuncunun takımıyla `step`'e verir (yapıcıya `team` eklendi). `ServerSource` 'ability' mesajını OnlineMatch'in verdiği işlevle yollar; sunucunun `invalidAbility`/`wrongPhase` hatası `rejectAbility()` ile sahneye iletilir (`isAbilityRejection`). Saf hedefleme `battle/abilityTargeting.ts` (+ test): hak = charges − görülen kendi 'cast' olayı; ready/aiming/pending/empty; geçerli hedef = arena sınırları içi (sim ile aynı, kenarlar dahil) ve alt şerit dışı; `warningProgress`. Savaş ekranı: alt şeridin ortasında Meteor butonu (Hak: N / Bekliyor…), butondan sürükle → meteor.radius izometrik daire (geçersizde kırmızı), alt şeritte "İptal için buraya bırak"; arenada bırakınca gönderilir, savaş durmaz. `MeteorView`: 'cast' olayında uyarı dairesi (kendi mavi, rakip kırmızı) çizilen tick'e göre delay boyunca dolar, son 8 tick'te taş düşer; 'impact'te patlama halkası + yalnızca ana kamera sarsıntısı (UI ayrı kamerada). Hasar hesaplanmaz.
- Online düzeltmeleri (PR 6 devamı): `FrameBuffer` yetişmesi (sekme gizlenip dönünce, ağ takılınca) meteoru atlamaz: verilmemiş 'cast' tick'inde durur, uyarı süren meteorun 'impact'i verilene kadar normal hızda oynar (önceden cast+impact aynı karede oynuyor, uyarı görünmüyordu). Olay→çizim kararı saf `battle/meteorEvent.ts` (`meteorEffect`: her iki takım çizilir, takım yalnızca renk ve hak düşmesi). Takım 1 testleri: ekran→dünya hedef çevirme ve rakip olaylarının kırmızı çizimi (`meteorEvent.test.ts`). Yerel sunucuyla iki istemcili denemede (takım 0 + takım 1) iki istemci de 4 meteor olayını aldı ve çizim zincirinden geçirdi. Online maç (meteor dahil) iki ayrı bilgisayarda tünel üzerinden denendi, başarılı (Kutay).
- Sprite'lar (PR 7, `src/sprites/`): Boot, balance.json'daki her şampiyon için `public/assets/champions/<id>/<id>.json` dosyasını fetch eder, saf `parseAtlas` (+ test) doğrular (4 animasyon + fps meta'dan, 5 yönün tüm kareleri, kare 64 veya 96); geçerliyse renkli atlas ve `_mask` atlası aynı JSON ile yüklenir. Dosya yok/bozuk → sessizce atlanır, birim daire görünümünde kalır. Yeni şampiyon = yalnızca dosya koymak. Animasyonlar oyun genelinde bir kez (`champion:<id>:<anim>:<yön>`). Saf yön `sprites/facing.ts` (+ test): ekrandaki hareketten 8 yön, GB/B/KB = GD/D/KD + flipX, yalnızca yürürken güncellenir (durunca/saldırınca son yön), 2 px eşik (çapadan birikerek) + 8° sınır histerezisi; başlangıç kendi KD, rakip GB. `UnitView` sprite modu: ayak elipsi (own/enemy, ince kenar + hafif dolgu), sprite origin (0.5, 0.75), ölçek `SPRITE_SCALE` (1), maske aynı kare/flip ile üstte own/enemy rengiyle çarpma tint'i, parlama aynı kareli FILL tint'li üçüncü sprite (yalnızca parlarken görünür), can çubuğu kare üst kenarının üstünde, ileri atılma yok; death bir kez oynar, sonra 400 ms solar, bitince animasyon durur. Menü kadrosu, Kadro ekranı (slot + şampiyon butonları) ve Yerleşim kartlarında sprite'ı olan şampiyonun küçük idle görseli (`addChampionThumb`/`setChampionThumb`, yön G).
- Kadro kaydı: saf `flow/savedSquad.ts` (+ test): `isValidSquad` (slot sayısı, bilinen id, aynı şampiyon sınırı), `parseSquad`/`loadSquad` (yok/bozuk/geçersiz → balance'taki ilk slotCount şampiyon), `saveSquad` (eksik kaydedilmez). Anahtar `microwars.squad` (geliştirmede `?device=2` ayrı). `session.getSavedSquad`/`setSavedSquad`; `resetSession` kadroyu kayıttan alır. Menü 5 slotu gösterir. Antrenman Sonuç'ta Tekrar Oyna aynı kadroyla doğrudan Tanıtım'a.
- Yeniden bağlanma (PR 8): SDK'nın otomatik yeniden bağlanması açık (`room.reconnection.enabled = true`; odada 5 sn kalınmadıysa SDK denemez). Kopunca `StatusScene` (her sahnenin üstünde, Boot'ta bir kez başlar, sahne listesinde en sonda) "Bağlantı koptu, yeniden bağlanılıyor..." gösterir; olmazsa mevcut hata ekranı. Rakip koparsa (`players[].connected`) "Rakibin bağlantısı koptu, bekleniyor"; dönünce kaybolur. Metin kararı saf `flow/connectionStatus.ts`. Saf `net/resumeStore.ts` (+ test): sessionStorage'da `microwars.reconnect` (token) ve `microwars.match` (oda kimliği + son gönderilen yerleşim + kullanılmış meteor hakkı), geliştirmede `?device` son eki. Token her bağlanmada (ilk + `onReconnect`) yazılır; bilerek çıkınca (`leave`/`leaveMatch`), bağlantı tamamen kopunca ve `battleResult` gelince silinir. Boot: token varsa `resumeMatch` (`client.reconnect`); olmazsa sessizce Menü. İlk durumun sahnesi `resumeSceneForPhase` (bekleme → Lobby kodu gösterir, geçiş/baskın/sonuç → kaçırılan battleResult Sonuç'u açar). Takım, kadro, rakip kadrosu, sayaç, hazır durumu sunucu durumundan. Yerleşim dönüşte `draftFromPlacements` ile geri gelir; açılıştaki taslak gönderilmez (boş yerleşim sunucudakini ezmez); hazır dendiyse kilitli açılır. Savaşta: güncel tick'ten devam (sunucu eski olayları yollamaz), can çubuğu başlangıcı `squadStartHp` (kapasite x balance canı; artık ilk kareden değil), kullanılmış hak `restoreUsed` ile geri gelmez. `battleResultAction`: ilk battleResult Savaş'taysa sahneye, değilse doğrudan Sonuç; tekrarı yok sayılır.
- Okunurluk (PR 9): yalnızca çizim, konumlar değişmez. Sprite ölçeği varsayılan 0.8 (`SPRITE_SCALE`), geliştirmede `?olcek=0.7` (0.3-2, virgül de olur; saf `spriteScaleFromQuery`). Boot'ta her şampiyonun renkli atlasından bir kez 1 px koyu konturlu kopya üretilir (`<doku>:outlined`, canvas; saf `outlineRgba` kare sınırını aşmaz) ve animasyonlar/thumbnail'lar onu kullanır; başarısızsa konturusuz doku. Ayak: yumuşak koyu gölge (bir kez üretilen radyal doku `unit:shadow`, LINEAR filtre, elipsin 1.35 katı) + own/enemy renginde 2 px halka (dolgu 0.12). Gövdeye id'ye göre sabit parlaklık (±%12; koyuda MULTIPLY, açıkta SCREEN tint) × derinlik gölgesi (arena kutusunun tepesinde %8 koyu, önde 0); maskeye yalnızca derinlik (takım rengi aynı belirginlikte). Tint 0.01 adımla yuvarlanır, değişmedikçe dokunulmaz. Yeni başlayan döngülü animasyon (idle/walk) id'ye göre başlangıç karesinden. Saf kararlar `battle/unitLook.ts` (+ test).
- `src/flow/` (oturum durumu, kadro taslağı, kayıtlı kadro, `PHASE_SCENE` eşlemesi, `secondsLeft`) + testler; `src/ui/` (Button, Countdown, tema).

## Yarım kalanlar (dosya + nerede kaldı)

- (yok)

## Sıradaki 3 iş

1. PR 9 tarayıcıda görsel kontrol: kalabalıkta ayrışma, `?olcek=0.7`/`0.8` karşılaştırma, 84 birimde akıcılık; sonra merge.
2. Sim birim aralığını artırınca kalabalığı yeniden değerlendir (ölçek varsayılanı).
3. Geçiş ekranı / baskın sahnesi (TASKS Blok 2).

Not: köy ve baskın çiziminde yapı boyutları balance'taki yapıların `size` alanından okunacak (sabit yazılmayacak).

## Bilinen buglar

- Dönüşte saat farkı ölçülmez (aşama az önce başlamamış olabilir); sayfa yenilenince sayaç cihaz ve sunucu saatinin aynı olduğunu varsayar (fark 0). Sahneyi sunucu değiştirdiği için zararsız.
- Kopukken gelen kendi 'cast' olayı kaçarsa (sunucu battleEvents'i yeniden yollamaz) o hak istemcide düşmez; sim fazla komutu sessizce yok sayar.
- Can çubuğu başlangıcı şampiyon seviyesini hesaba katmaz (istemci seviyeyi bilmiyor); yükseltmeler gelince oran %100'ü geçebilir.

- Şampiyon kilidi açıksa (`ENFORCE_CHAMPION_LOCKS`) varsayılan/kayıtlı kadroda kilitli şampiyon olabilir; sunucu reddeder, hata ekranı 'kadro geçersiz' gösterir. Köy ekranı gelince kadro ekranı yalnızca açık şampiyonları sunmalı.

## Nasıl çalıştırılır ve test edilir

- `pnpm --filter @microwars/client dev` → http://localhost:5173
- `pnpm --filter @microwars/client build` / `typecheck` / `test`
- Geliştirme modunda `?team=1` ile takım 1 görünümü denenir (antrenman).
- Online: kök `.env` `VITE_SERVER_URL` (ör. `wss://<ad>.trycloudflare.com`); iki sekme, ikincisinde `?device=2`.

## Verilmiş kararlar ve nedenleri

- Mantıksal çözünürlük 1280x720, `Scale.FIT`, `pixelArt: true`. Neden: yatay ekran, web + Android aynı oran, piksel sprite bulanıklaşmasın.
- Workspace paketleri Vite içinde kaynaktan çözülür (`source` koşulu); önce build gerekmez.
- Phaser 4 kullanılıyor; Phaser 3 örnekleri doğrulanmadan kullanılmaz.
- Online'da sahneyi sunucunun `phase`'i sürer (yalnızca intro/placement/battle); Sonuç'a `battleResult` geçirir, geçiş/baskın aşamalarında Sonuç'ta kalınır. raidDecision gönderilmez.
- Saat farkı yalnızca canlı aşama değişiminden ölçülür; katılırken gelen ilk durum da canlı sayılır (aşama katılımla değişir). Ağ gecikmesi kadar sayaç geç bitebilir; sahneyi sunucu değiştirdiği için zararsız.
- Online oda tek maçlık: Sonuç'ta Tekrar Oyna yok.
- Aşama sahneleri `PhaseScene` iskeletini kullanır (başlık, geri sayım, İleri); içerik sonraki PR'larda.
- Sonuç `session.battleResult`'tan (yalnızca sim/sunucu); `winner` alanı kaldırıldı.
- Renkler takım numarasına değil bakış açısına göre; zemin/birim/kart/slot hepsi `SIDE_COLORS` (ui/side.ts).
- `PhaseScene.createTimer` geçersiz kılınabilir: savaş sayacı tick'ten, savaşı sayaç değil `onEnd` bitirir.
- Yerel tohum istemcide `Math.random` ile (sim dışı; online'da sunucu verir).
- Can çubuğu/parlama için can ve durum ara değerlenmez, ulaşılan kareden alınır; ölüm görseli `death` olayıyla başlar, olay kaçarsa ölü birim gizlenir.
- Can çubuğu daire çapında, 2 px, zemini yarı saydam (kalabalıkta birimleri kapatmasın).
- İleri atılma yönü rakip tarafa doğru (hedef karede yok); süre görsel sabit.
- Plan (PR 1-7): sahne akışı, arena, yerleşim, savaş + LocalSimSource, Colyseus, meteor, asset yükleyici.
- İzdüşüm: 2:1, `isoForArena` arena ölçüsünden origin ve karo hesaplar; arena her ölçüde ekranda x 128-1152, y 64-576 kutusuna oturur. Arena 24x40 (genişlik 24, yükseklik 40, dikey; PR #24) → origin 768, karo 32x16; takım 0 y 22-40, takım 1 y 0-18. Grup/birim boyutu `arenaView.iso` ile; üst 64 / alt 144 px UI. Takım 1 için önce (W-x, H-y): her oyuncu kendi yarısını altta görür.
- UI ayrı kamerada (`PhaseScene.ui` + `uiCamera`); ana kamera yalnız arenayı çizer, böylece kamera zoom/pan UI'ı etkilemez. Yeni UI nesneleri `this.ui`'a eklenmeli.
- Arena `session.arenaId`'den (şimdilik balance.arenas'taki ilk arena); online'da sunucudan gelecek.
- Vitest'in workspace paketlerini kaynaktan çözmesi için vite.config'e `ssr.resolve.conditions` eklendi.
- Grup görünümü: shared/sim'de dışa açık diziliş fonksiyonu yok; grup tek elips + "şampiyon sayı". Dünya yarıçapı `unitRadius * sqrt(count)` (alan asker sayısıyla orantılı). Sim dışa açık diziliş verirse o kullanılacak.
- Antrenman rakibi: `TRAINING_OPPONENT_SQUAD` (session.ts) = balance.json'daki ilk slotCount şampiyon.
- Sayaç: online ve `session.phaseEndsAt` varsa ona, yoksa yerel süreye göre (PhaseScene). Online'da bitince `onTimeUp` (Yerleşim girdiyi kilitler).
- `session.placements` yalnızca oyuncunun yerleştirdiklerini tutar; kalanları sim varsayılan sıraya koyar.
- Arena nesneleri `arenaView`'e, UI `this.ui`'a eklenir; container çocukları depth'e göre sıralanmadığından yenilemede `arenaView.sort('depth')`.
- Yerleşim girdisi sahne düzeyi pointer olaylarıyla elle isabet testi yapar (kart dikdörtgeni, grup elipsi; dokunma alanı en az MIN_TOUCH). Böl butonu ve panel alanındaki basışlar sahne işleyicisinde atlanır, yoksa arkadaki kart sürükleme başlatır.
- Sürükleme eşiği ekran pikselidir (`pointer` oyun pikseli verir, `scale.displayScale` ile çevrilir). Neden: küçük ekranda 10 oyun px ≈ 6 ekran px; basılı tutarken parmak titremesi sürükleme sayılıyor, bölme paneli açılmıyordu.
- Meteor bekleme durumu: sim hak bitmiş/arena dışı komutu sessizce yok sayar, red mesajı gelmez; bu yüzden 'cast' veya red gelmezse buton 3 sn sonra geri açılır (`ABILITY_PENDING_TIMEOUT_MS`, ağ sabiti). Sunucunun `wrongPhase` hatası da yetenek reddi sayılır (savaşta bekleyen komut yoksa etkisiz).
- Meteor olayları çizilen tick'e ulaşınca (FrameBuffer.takeEvents) oynar; hak da o anda düşer. cast/impact eşleşmesi takım + dünya noktasıyla.
- Taş çarpma anında yere değsin diye uyarının son tick'lerinde düşer; patlama ve sarsıntı 'impact' olayıyla.
- Sprite yükleme önce JSON'u fetch edip doğrular, sonra Phaser'a nesne olarak verir. Neden: Vite geliştirme sunucusu olmayan dosyaya index.html döndürüyor (200); doğrudan `load.atlas` hata/uyarı üretir. Eksik görsel PNG'de doku oluşmaz, şampiyon daire kalır.
- Saldırı animasyonu atlasta döngüsüz; `attacking` durumu sürdükçe bittiğinde yeniden başlar (sim'de vuruş başına olay yok, `damage` olayına bağlanmadı).
- Yön yalnızca `moving` durumunda ekran hareketinden; saldırıda hedefe dönme yok (hedef karede yok).
- Maske ve parlama gövdenin animasyonunu değil karesini izler (her karede `setFrame`, yalnızca değişince); ayrı animasyon tanımı yok.
