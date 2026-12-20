# apps/client — Phaser istemcisi (Parça B)

## Sorumluluk

Sahneler, izometrik çizim, girdi ve UI. Meydan savaşında sunucudan gelen durumu çizer; baskında `@microwars/sim` motorunu yerelde çalıştırır ve komutları sunucuya yollar.

## Klasör yapısı

```
index.html
vite.config.ts      envDir kök; workspace paketleri kaynaktan çözülür (source koşulu)
src/
  main.ts           Phaser.Game ayarı (1280x720, FIT, pixelArt)
  scenes/           Boot, Menu, Squad, Lobby, Intro/PhaseScene, Placement, Battle, Transition, Raid, RaidResult, Result, Error
  battle/           BattleSource, LocalSimSource, ServerSource, FrameBuffer (saf), UnitView, championLook
  net/              Colyseus bağlantısı (OnlineMatch), misafir girişi, cihaz kimliği, saat farkı, durum→SimFrame, sunucu adresi
  placement/        yerleşim taslağı (saf)
  raid/             RaidSource (yerel baskın), geçiş özeti, bırakma ve sonuç yardımcıları (saf)
  village/          döndürülmüş köy izdüşümü (saf), VillageView, StructureView
  iso/              izdüşüm, bölgeler, derinlik, ArenaView
  flow/             oturum, aşama→sahne, zaman
  ui/               Button, Countdown, tema, side (own/enemy renkleri)
public/assets/      Codex'in ürettiği sprite sheet + atlas JSON (elle düzenlenmez)
```

Planlanan sahneler: Boot, Menü (oda aç / kodla katıl), Kadro, Tanıtım, Yerleşim, Savaş, Geçiş, Baskın, Sonuç, Köy.

## Komutlar

- `pnpm --filter @microwars/client dev` → http://localhost:5173
- `pnpm --filter @microwars/client build` / `typecheck` / `test`
- Sunucu adresi: kök `.env` içindeki `VITE_SERVER_URL` (ws:// veya wss://; HTTP için `serverEndpoints` çevirir).
- İki sekmede iki oyuncu (geliştirme): ikinci sekmede `?device=2`.

## Sınırlar

- Oyun kuralı hesaplamaz (hasar, zafer, geçiş, ganimet). Kurallar sim'de, sonuçlar sunucudan.
- Simülasyon koordinatı 2D mantıksaldır (ölçü balance.arenas'tan; şu an 24x40: genişlik 24, yükseklik 40, dikey); izometrik dönüşüm yalnızca burada yapılır, origin ve karo ölçüsü arenadan hesaplanır (`isoForArena`). Takım 1 oyuncusu için alan çevrilerek gösterilir.
- Ağ mesajları yalnızca `@microwars/shared` protokolündeki tiplerle gönderilir.
- Android (Capacitor) Blok 3'te; şimdilik yalnızca web.
- Phaser 4 kullanılıyor. Phaser 3 örneklerini kullanmadan önce Phaser 4 dokümantasyonundan doğrula.
