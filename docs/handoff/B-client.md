# HANDOFF — Parça B: client (apps/client)

> Her 10 saatin son saatinde ve her görev sonunda güncellenir. Rotasyonda devralan kişi önce bunu okur.

**Son güncelleme:** 2026-12-20, PR 4 (savaş), KutaySerhat + Claude

## Bitenler

- Kurulum: Phaser + Vite iskeleti.
- Sahne akışı: Boot → Menu (Oda aç / Kodla katıl / Antrenman) → Squad → Intro → Placement → Battle → Result. Süreler balance.timings, kadro kuralları balance.squad. Oda kodu ekran tuş takımı + klavye.
- İzometrik arena (PR 2): `src/iso/` saf fonksiyonlar (`worldToScreen`/`screenToWorld` takım parametreli, `isInOwnHalf`/`zoneOf`, `depthFromScreenY`) + testler; `ArenaView` (karo zemin, kendi yarı takım renginde, rakip yarı koyu ton, tarafsız bant). Tanıtım/Yerleşim/Savaş aynı ArenaView'i kullanır. Tanıtımda kamera turu (1.8x kendi yarı → rakip yarı → 1x tam görünüm, toplam introSeconds).
- Yerleşim (PR 3): saf taslak `src/placement/draft.ts` (slot başına kalan, ekle/taşı/geri çek, Geri Al, `toPlacements`) + testler; `PlacementScene` (alt çubukta 5 slot kartı + Geri Al + Hazır; karttan sürükle = kalanların hepsi tek grup; kartın Böl butonu veya 350 ms basılı tut (<10 ekran px) = kartın üstünde bölme paneli (-/+/Yarısı; dışına basınca veya sürükleme bitince kapanır); yerleşmiş grup taşınır, alt çubuğa bırakılırsa slota döner; kendi yarıda yeşil / dışında kırmızı gölge; yerleşmeyenler `defaultPlacements` ile yarı saydam önizleme; üst solda rakibin 5 slotu). Hazır veya süre bitince `session.placements`'a yazılır, Savaş'a geçilir.
- Küçük düzeltmeler: rakip yarı rakip rengine daha belirgin, üst 64 / alt 144 px yarı saydam UI şeritleri, metinlerde PR numarası yok.
- Renkler bakış açısına göre (`src/ui/side.ts`, own/enemy): kendi taraf her zaman mavi birim + yeşil zemin, rakip kırmızı; `?team=1` aynı renkleri görür. Yerleşim ipucu ilk başarılı yerleştirmeden sonra gizlenir.
- Savaş (PR 4): `BattleSource` arayüzü (start/stop/onFrame/onEvents/onEnd, `frameIntervalMs`); `LocalSimSource` (`createBattleEngine`, rAF + 50 ms sabit adım biriktiricisi `fixedStep`, karede en fazla 5 adım; girdi `buildLocalMatchInput`: kendi kadro + yerleşim, rakip kadro + boş yerleşim, players takım sırasına göre). `FrameBuffer` (saf): çizim bir kare aralığı geriden, konum lerp, can/durum ulaşılan kareden, olaylar çizilen tick'e ulaşınca bir kez; 3 aralıktan fazla gerideyse atlar. `UnitView`: unitRadius dairesi, own/enemy halka, `championLook` (balance sırasıyla iç renk + baş harf, bilinmeyende varsayılan), hasarlıysa can çubuğu, beyaz parlama, attacking'de ileri atılma, ölüm olayında 300 ms küçülüp solma; derinlik her karede ekranY. Alt şerit: solda kendi, sağda rakip 5 slot (yaşayan sayısı) + can oranı çubuğu (`teamSummary`: slot oranlarının ortalaması, slot başlangıç canı ilk kareden `slotStartHp` ile saklanır). Sayaç tick'ten; onEnd → 1,5 sn → Sonuç. Sonuç: Zafer/Yenilgi, Türkçe bitiş nedeni (`endReasonText`; `tiebreak` ve bilinmeyen neden: "Tam eşitlik! Kazananı kura belirledi."), slot başına sağ kalan, Tekrar Oyna / Menü.
- `src/flow/` (oturum durumu, kadro taslağı, `PHASE_SCENE` eşlemesi, `secondsLeft`) + testler; `src/ui/` (Button, Countdown, tema).

## Yarım kalanlar (dosya + nerede kaldı)

- (yok)

## Sıradaki 3 iş

1. PR 5: Colyseus bağlantısı: `ServerSource implements BattleSource` (`frameIntervalMs` 100; units şeması → SimFrame, `battleEvents` → onEvents, `battleResult` → onEnd), `phaseEndsAt` → `session.phaseEndsAt`, rakip kadrosu sunucudan. BattleScene'de yalnızca kaynak seçimi değişir.
2. PR 6: meteor hedefleme ve efekti (meteor olayları FrameBuffer.takeEvents'ten gelir).
3. PR 7: asset yükleyici (atlas, yönler, takım rengi maskesi); `UnitView` daire yerine sprite.

## Bilinen buglar

- (yok)

## Nasıl çalıştırılır ve test edilir

- `pnpm --filter @microwars/client dev` → http://localhost:5173
- `pnpm --filter @microwars/client build` / `typecheck` / `test`
- Geliştirme modunda `?team=1` ile takım 1 görünümü denenir.

## Verilmiş kararlar ve nedenleri

- Mantıksal çözünürlük 1280x720, `Scale.FIT`, `pixelArt: true`. Neden: yatay ekran, web + Android aynı oran, piksel sprite bulanıklaşmasın.
- Workspace paketleri Vite içinde kaynaktan çözülür (`source` koşulu); önce build gerekmez.
- Phaser 4 kullanılıyor; Phaser 3 örnekleri doğrulanmadan kullanılmaz.
- Online seçenekleri (Oda aç / Katıl) şimdilik yerel akışı oynatır; bağlantı PR 5'te ServerSource ile.
- Aşama sahneleri `PhaseScene` iskeletini kullanır (başlık, geri sayım, İleri); içerik sonraki PR'larda.
- Sonuç `session.battleResult`'tan (yalnızca sim/sunucu); `winner` alanı kaldırıldı.
- Renkler takım numarasına değil bakış açısına göre; zemin/birim/kart/slot hepsi `SIDE_COLORS` (ui/side.ts).
- `PhaseScene.createTimer` geçersiz kılınabilir: savaş sayacı tick'ten, savaşı sayaç değil `onEnd` bitirir.
- Yerel tohum istemcide `Math.random` ile (sim dışı; online'da sunucu verir).
- Can çubuğu/parlama için can ve durum ara değerlenmez, ulaşılan kareden alınır; ölüm görseli `death` olayıyla başlar, olay kaçarsa ölü birim gizlenir.
- Can çubuğu daire çapında, 2 px, zemini yarı saydam (kalabalıkta birimleri kapatmasın).
- İleri atılma yönü rakip tarafa doğru (hedef karede yok); süre görsel sabit.
- Plan (PR 1-7): sahne akışı, arena, yerleşim, savaş + LocalSimSource, Colyseus, meteor, asset yükleyici.
- İzdüşüm: 2:1, `isoForArena` arena ölçüsünden origin ve karo hesaplar; arena her ölçüde ekranda x 128-1152, y 64-576 kutusuna oturur (40x24 → origin 512, 24x40 → 768; ikisinde de karo 32x16). Grup/birim boyutu `arenaView.iso` ile; üst 64 / alt 144 px UI. Takım 1 için önce (W-x, H-y): her oyuncu kendi yarısını altta görür.
- UI ayrı kamerada (`PhaseScene.ui` + `uiCamera`); ana kamera yalnız arenayı çizer, böylece kamera zoom/pan UI'ı etkilemez. Yeni UI nesneleri `this.ui`'a eklenmeli.
- Arena `session.arenaId`'den (şimdilik balance.arenas'taki ilk arena); online'da sunucudan gelecek.
- Vitest'in workspace paketlerini kaynaktan çözmesi için vite.config'e `ssr.resolve.conditions` eklendi.
- Grup görünümü: shared/sim'de dışa açık diziliş fonksiyonu yok; grup tek elips + "şampiyon sayı". Dünya yarıçapı `unitRadius * sqrt(count)` (alan asker sayısıyla orantılı). Sim dışa açık diziliş verirse o kullanılacak.
- Antrenman rakibi: `TRAINING_OPPONENT_SQUAD` (session.ts) = balance.json'daki ilk slotCount şampiyon.
- Sayaç: online ve `session.phaseEndsAt` varsa ona, yoksa yerel süreye göre (PhaseScene).
- `session.placements` yalnızca oyuncunun yerleştirdiklerini tutar; kalanları sim varsayılan sıraya koyar.
- Arena nesneleri `arenaView`'e, UI `this.ui`'a eklenir; container çocukları depth'e göre sıralanmadığından yenilemede `arenaView.sort('depth')`.
- Yerleşim girdisi sahne düzeyi pointer olaylarıyla elle isabet testi yapar (kart dikdörtgeni, grup elipsi; dokunma alanı en az MIN_TOUCH). Böl butonu ve panel alanındaki basışlar sahne işleyicisinde atlanır, yoksa arkadaki kart sürükleme başlatır.
- Sürükleme eşiği ekran pikselidir (`pointer` oyun pikseli verir, `scale.displayScale` ile çevrilir). Neden: küçük ekranda 10 oyun px ≈ 6 ekran px; basılı tutarken parmak titremesi sürükleme sayılıyor, bölme paneli açılmıyordu.
