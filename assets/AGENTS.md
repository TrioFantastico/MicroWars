# assets/ — Görsel üretim kuralları (Codex)

Önce kökteki PROJECT.md ve CLAUDE.md'yi oku.

## Stil

- **Stilize 3D piksel.** Low-poly modeller Blender'da düşük çözünürlükte (ör. 64 px) render edilir, en yakın komşu yöntemiyle büyütülür (bulanıklık yok).
- Sabit izometrik kamera, sabit ışık, ortak palet. Bunlar tek bir ortak ayar dosyasından okunur; model başına değiştirilmez.

## Yönler ve animasyonlar

- 5 yön render edilir: **G, GD, D, KD, K**. Diğer 3 yön (GB, B, KB) istemcide yatay aynalanarak elde edilir.
- Animasyonlar: **idle, walk, attack, death**.
- Takım rengi ayrı bir **maske katmanında** (ayrı sprite sheet) üretilir; istemci renklendirir.

## Çıktı

- Sprite sheet (PNG) + Phaser atlas JSON.
- Hedef: `apps/client/public/assets/<tür>/<id>/` (ör. `champions/barbar/`). Dosya adları balance.json anahtarlarıyla aynıdır (`barbar`, `okcu_kulesi`...).
- Ara render çıktıları `assets/renders/` altında kalır (git'e girmez).

## Üretim

- Her şey Blender Python script'iyle, headless üretilir: `blender -b <dosya.blend> -P assets/scripts/<script>.py -- <argümanlar>`.
- Elle render veya elle düzenlenmiş PNG yok; aynı script aynı çıktıyı verir.

## Klasörler

```
assets/
  blender/   .blend kaynakları (model, rig, animasyon)
  scripts/   render ve paketleme script'leri (Python)
  renders/   ara çıktı önbelleği (git dışı)
```
