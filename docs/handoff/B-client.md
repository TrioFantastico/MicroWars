# HANDOFF — Parça B: client (apps/client)

> Her 10 saatin son saatinde ve her görev sonunda güncellenir. Rotasyonda devralan kişi önce bunu okur.

**Son güncelleme:** 2026-12-20, PR 2 (izometrik arena), KutaySerhat + Claude

## Bitenler

- Kurulum: Phaser + Vite iskeleti.
- Sahne akışı: Boot → Menu (Oda aç / Kodla katıl / Antrenman) → Squad → Intro → Placement → Battle → Result. Süreler balance.timings, kadro kuralları balance.squad. Oda kodu ekran tuş takımı + klavye.
- İzometrik arena (PR 2): `src/iso/` saf fonksiyonlar (`worldToScreen`/`screenToWorld` takım parametreli, `isInOwnHalf`/`zoneOf`, `depthFromScreenY`) + testler; `ArenaView` (karo zemin, kendi yarı takım renginde, rakip yarı koyu ton, tarafsız bant). Tanıtım/Yerleşim/Savaş aynı ArenaView'i kullanır. Tanıtımda kamera turu (1.8x kendi yarı → rakip yarı → 1x tam görünüm, toplam introSeconds).
- `src/flow/` (oturum durumu, kadro taslağı, `PHASE_SCENE` eşlemesi, `secondsLeft`) + testler; `src/ui/` (Button, Countdown, tema).

## Yarım kalanlar (dosya + nerede kaldı)

- (yok)

## Sıradaki 3 iş

1. PR 3: yerleşim ekranı (alt çubuktan sürükle-bırak, basılı tut = böl, Geri al, Hazır; sayaç çevrimdışı yerel / online phaseEndsAt). `isInOwnHalf` + `screenToWorld` hazır.
2. PR 4: BattleSource arayüzü + MockSource (`src/mocks`), 10 Hz → lerp; birim derinliği `depthFromScreenY`.
3. PR 5: asset yükleyici + LocalSimSource ile antrenman.

## Bilinen buglar

- (yok)

## Nasıl çalıştırılır ve test edilir

- `pnpm --filter @microwars/client dev` → http://localhost:5173
- `pnpm --filter @microwars/client build` / `typecheck`

## Verilmiş kararlar ve nedenleri

- Mantıksal çözünürlük 1280x720, `Scale.FIT`, `pixelArt: true`. Neden: yatay ekran, web + Android aynı oran, piksel sprite bulanıklaşmasın.
- Workspace paketleri Vite içinde kaynaktan çözülür (`source` koşulu); önce build gerekmez.
- Phaser 4 kullanılıyor; Phaser 3 örnekleri doğrulanmadan kullanılmaz.
- Online seçenekleri (Oda aç / Katıl) şimdilik yerel akışı oynatır; bağlantı PR 6'da ServerSource ile.
- Aşama sahneleri `PhaseScene` iskeletini kullanır (başlık, geri sayım, İleri); içerik sonraki PR'larda.
- Sonuç ekranındaki kazanan yer tutucu; gerçek değer sim/sunucudan gelecek.
- Plan (PR 1-7): sahne akışı, arena, yerleşim, savaş oynatma, asset + antrenman (LocalSimSource), Colyseus, meteor.
- İzdüşüm: 2:1, 1 birim = 32x16 px, origin (512, 64) → 40x24 arena ekranda x 128-1152, y 64-576; üst 64 / alt 144 px UI. Takım 1 için önce (W-x, H-y): her oyuncu kendi yarısını altta görür.
- UI ayrı kamerada (`PhaseScene.ui` + `uiCamera`); ana kamera yalnız arenayı çizer, böylece kamera zoom/pan UI'ı etkilemez. Yeni UI nesneleri `this.ui`'a eklenmeli.
- Arena `session.arenaId`'den (şimdilik balance.arenas'taki ilk arena); online'da sunucudan gelecek.
- Vitest'in workspace paketlerini kaynaktan çözmesi için vite.config'e `ssr.resolve.conditions` eklendi.
