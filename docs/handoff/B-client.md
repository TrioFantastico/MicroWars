# HANDOFF — Parça B: client (apps/client)

> Her 10 saatin son saatinde ve her görev sonunda güncellenir. Rotasyonda devralan kişi önce bunu okur.

**Son güncelleme:** 2026-12-20, PR 1 (sahne akışı), KutaySerhat + Claude

## Bitenler

- Kurulum: Phaser + Vite iskeleti.
- Sahne akışı: Boot → Menu (Oda aç / Kodla katıl / Antrenman) → Squad → Intro → Placement → Battle → Result. Süreler balance.timings, kadro kuralları balance.squad. Oda kodu ekran tuş takımı + klavye.
- `src/flow/` (oturum durumu, kadro taslağı, `PHASE_SCENE` eşlemesi, `secondsLeft`) + testler; `src/ui/` (Button, Countdown, tema).

## Yarım kalanlar (dosya + nerede kaldı)

- (yok)

## Sıradaki 3 iş

1. PR 2: 2:1 izometrik arena (1 birim = 32x16 px), takım parametreli dönüşüm + ters dönüşüm testleri, tanıtım kamerası.
2. PR 3: yerleşim ekranı (alt çubuktan sürükle-bırak, basılı tut = böl, Geri al, Hazır).
3. PR 4: BattleSource arayüzü + MockSource (`src/mocks`), 10 Hz → lerp.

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
