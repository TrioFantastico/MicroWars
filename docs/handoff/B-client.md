# HANDOFF — Parça B: client (apps/client)

> Her 10 saatin son saatinde ve her görev sonunda güncellenir. Rotasyonda devralan kişi önce bunu okur.

**Son güncelleme:** (tarih, saat, kim)

## Bitenler

- Kurulum: Phaser + Vite iskeleti, "MicroWars" yazan BootScene.

## Yarım kalanlar (dosya + nerede kaldı)

- (yok)

## Sıradaki 3 iş

1. Sahne akışı iskeleti (Menü → Kadro → Tanıtım → Yerleşim → Savaş → Sonuç).
2. İzometrik arena çizimi (40x24 mantıksal → izometrik dönüşüm).
3. Yerleşim ekranı ve sahte `SimFrame` verisiyle savaş oynatma.

## Bilinen buglar

- (yok)

## Nasıl çalıştırılır ve test edilir

- `pnpm --filter @microwars/client dev` → http://localhost:5173
- `pnpm --filter @microwars/client build` / `typecheck`

## Verilmiş kararlar ve nedenleri

- Mantıksal çözünürlük 1280x720, `Scale.FIT`, `pixelArt: true`. Neden: yatay ekran, web + Android aynı oran, piksel sprite bulanıklaşmasın.
- Workspace paketleri Vite içinde kaynaktan çözülür (`source` koşulu); önce build gerekmez.
- Phaser 4 kullanılıyor; Phaser 3 örnekleri doğrulanmadan kullanılmaz.
