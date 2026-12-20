# Codex görevi: karakter render hattı (ilk model: barbar)

Önce kökteki `PROJECT.md`, `CLAUDE.md` ve `assets/AGENTS.md` dosyalarını oku. Stil kuralları AGENTS.md'de; bu dosya yapılacak işi ve teknik sözleşmeyi tanımlar.

## Hedef

Tek komutla, headless Blender'da low-poly bir karakteri 5 yön × 4 animasyon olarak render eden ve Phaser'ın doğrudan yüklediği sprite sheet + atlas JSON + takım rengi maskesi üreten script. Bu görevde **yalnızca barbar** üretilir.

## Tek komut

Depo kökünden:

```
blender -b --factory-startup --python-exit-code 1 -P assets/scripts/render_character.py -- barbar
```

- macOS'ta `blender` PATH'te değilse: `/Applications/Blender.app/Contents/MacOS/Blender`. Hedef sürüm 5.3.
- Yeni karakter = `assets/scripts/characters/<id>.py` ekle + aynı komutu `<id>` ile çalıştır. Başka dosya değişmez.
- `<id>`, `packages/shared/data/balance.json` içindeki `champions` anahtarı olmalı; değilse script anlaşılır hata verip sıfırdan farklı kodla çıkar.
- Ek paket yok: yalnızca Blender'ın kendi Python'u, `numpy` ve standart kütüphane. Pillow, ImageMagick yok.

## Dosyalar

```
assets/scripts/
  render_character.py     giriş noktası: argüman, sahne, render döngüsü
  render_config.py        ortak ayarlar: kamera, ışık, palet, yönler, animasyonlar
  sheet.py                kareleri birleştirme, PNG ve atlas JSON yazma (bpy kullanmaz)
  characters/barbar.py    barbarın modeli ve pozları
assets/renders/<id>/      ara kareler ve önizleme (git dışı)
apps/client/public/assets/champions/<id>/
  <id>.png                renkli sprite sheet
  <id>_mask.png           takım rengi maskesi, aynı yerleşim
  <id>.json               Phaser atlas (JSON Hash), iki PNG için ortak
```

Model ve animasyon Python koduyla kurulur; bu görevde `.blend` dosyası gerekmez. Karakter modülü yalnızca kendi geometrisini ve pozlarını bilir; kamera, ışık ve palet oradan değiştirilemez.

## Kamera (istemciyle birebir)

**Tüm kare boyutlarında** ayak noktası sol üstten ölçüldüğünde genişliğin %50’sinde ve yüksekliğin %75’inde sabittir. Kamera ve atlas aynı noktayı kullanır.

İstemci 2:1 izometrik çizer: 1 mantıksal birim = 32×16 px karo. Bu değerler Blender 5.3'te ölçüldü:

| Ayar                | Değer                                                           |
| ------------------- | --------------------------------------------------------------- |
| Tür                 | Ortografik                                                      |
| Dönüş (XYZ, derece) | 60, 0, 45                                                       |
| Ölçek               | 32 / √2 ≈ 22.627 px / birim; `ortho_scale = kare_px / 22.627`   |
| Kare                | 64×64 px (`ortho_scale` ≈ 2.828)                                |
| Zemin noktası       | Dünya orijini karede (32, 48) pikseline düşer: `shift_y = 0.25` |

- Blender 1 birim = oyun 1 birim. Karakter orijinde, ayakları z = 0'da durur.
- Doğrulama: oyun ekseni x+ ekranda (+16, +8) px, y+ ise (−16, +8) px. Oyunun y ekseni aşağı, Blender'ınki yukarı bakar: oyun (x, y) = Blender (x, −y).
- Büyük karakterler (ör. dev) için modül `FRAME_SIZE = 96` verebilir; px / birim oranı değişmez, zemin noktası (kare / 2, kare × 0.75) olur (96 px'te (48, 72)). Bir şampiyonun tüm kareleri aynı boyuttadır ve ayak noktası hepsinde aynı pikseldedir.

## Yönler

Yönler **ekrana göredir**. Model varsayılan olarak Blender'da −Y'ye bakar; her yön için Z ekseninde döndürülür, kamera ve ışık sabit kalır.

| Yön | Ekranda bakış    | Z dönüşü |
| --- | ---------------- | -------- |
| G   | aşağı (kameraya) | 45°      |
| GD  | sağ alt          | 90°      |
| D   | sağ              | 135°     |
| KD  | sağ üst          | 180°     |
| K   | yukarı           | 225°     |

Kalan 3 yön **üretilmez**; istemci aynı kareyi `flipX` ile çizer:

| Yön | Ekranda bakış | Kaynak kare  |
| --- | ------------- | ------------ |
| GB  | sol alt       | GD + `flipX` |
| B   | sol           | D + `flipX`  |
| KB  | sol üst       | KD + `flipX` |

## Animasyonlar

| Ad     | Kare | Önerilen fps | Döngü | Sim durumu  |
| ------ | ---- | ------------ | ----- | ----------- |
| idle   | 4    | 6            | evet  | `idle`      |
| walk   | 6    | 10           | evet  | `moving`    |
| attack | 6    | 10           | hayır | `attacking` |
| death  | 6    | 10           | hayır | `dead`      |

- Adlar istemcideki animasyon adlarıdır; çevrilmez, büyük harf kullanılmaz.
- Döngülü animasyonlarda son kareden ilk kareye geçiş sıçramaz. `death` son karesi yerde yatan bedendir.
- `walk` yerinde yürür, konumu istemci taşır. Vuruş anı `attack`'ın 3. karesidir (indeks 2).

## Kare adları ve atlas

Kare adı: `<animasyon>_<yön>_<NN>`; `NN` 00'dan başlar ve her zaman 2 hanelidir. Örnek: `walk_GD_00` … `walk_GD_05`. Toplam 22 × 5 = **110 kare**.

Yerleşim: satır = yön (G, GD, D, KD, K), sütun = idle, walk, attack, death kareleri sırayla. 64 px karede sheet 1408×320 px. Kırpma, döndürme ve boşluk yok.

```json
{
  "frames": {
    "idle_G_00": {
      "frame": { "x": 0, "y": 0, "w": 64, "h": 64 },
      "rotated": false,
      "trimmed": false,
      "spriteSourceSize": { "x": 0, "y": 0, "w": 64, "h": 64 },
      "sourceSize": { "w": 64, "h": 64 },
      "pivot": { "x": 0.5, "y": 0.75 }
    }
  },
  "meta": {
    "image": "barbar.png",
    "format": "RGBA8888",
    "size": { "w": 1408, "h": 320 },
    "scale": "1",
    "animations": {
      "idle": { "frames": 4, "fps": 6, "loop": true }
    }
  }
}
```

`pivot` zemin noktasıdır, Phaser atlas okuyucusu bunu kare pivotu olarak alır. `meta.animations` dört animasyonu da içerir.

İstemcide kullanım (bilgi amaçlı; bu görevde istemci kodu yazılmaz):

```ts
this.load.atlas(
  'barbar',
  'assets/champions/barbar/barbar.png',
  'assets/champions/barbar/barbar.json',
);
this.load.atlas(
  'barbar_mask',
  'assets/champions/barbar/barbar_mask.png',
  'assets/champions/barbar/barbar.json',
);
this.anims.generateFrameNames('barbar', { prefix: 'walk_GD_', start: 0, end: 5, zeroPad: 2 });
```

## Takım rengi maskesi

- Takım renginde olacak yüzeyler (barbarda kuşak ve omuzluk) adı `team` ile başlayan malzemeyi kullanır; malzeme açık, nötr gridir.
- Her kare iki kez render edilir: önce normal, sonra `team` dışındaki tüm malzemeler **Holdout** ile. Böylece önde duran kol veya silah maskeyi doğru keser.
- Maske PNG'si: takım yüzeylerinin gri tonlu, ışıklı hali; geri kalanı saydam. İstemci maskeyi renkli sprite'ın üstüne aynı kareyle çizip takım rengiyle boyar (tint).
- Maskedeki her opak piksel, renkli sheet'te de opaktır.

## Render ayarları

- Cycles, CPU, sabit seed, düşük örnek sayısı (ör. 16); denoise ve adaptive sampling kapalı.
- Keskin piksel: piksel filtresi `BOX`, genişlik 0.01. Saydam arka plan, görünüm dönüşümü `Standard`.
- Render alfası yine de ara değerler içerebilir: alfa 0.5'ten eşiklenir, sonuç yalnızca 0 veya 255 olur. Saydam piksellerin RGB'si 0 yapılır.
- Renkler `render_config.py` içindeki ortak palete en yakın renge indirgenir (en fazla 32 renk). Maske gri tonları da sabit birkaç basamağa indirgenir.
- Işık: tek güneş, sabit açı + zayıf dolgu. Model başına değişmez.
- Render doğrudan hedef çözünürlükte yapılır; küçültme veya bulanık ölçekleme yok.

## Barbar modeli

- En fazla ~500 üçgen, düz gölgeleme. 64 px'te okunacak abartılı oranlar: büyük baş, geniş omuz, iri balta.
- Yaklaşık 1.5 birim boy, gövde genişliği 0.6 birim civarı (oyundaki çarpışma çapı). Balta dahil hiçbir karede 64×64'ün dışına taşmaz.
- Basit parçalı gövde yeter (baş, gövde, kollar, bacaklar, balta); pozlar parçaların dönüş ve konumlarıyla verilir, kemik şart değil.
- 5 yönde ve uzaktan bakınca ön ile arka ayırt edilir (ör. sakal önde, pelerin veya saç arkada).

## Tekrarlanabilirlik

Aynı komut iki kez çalışınca üç çıktı dosyası bayt bayt aynı olmalı. Blender'ın kendi yazdığı PNG'ler her çalıştırmada farklı bayt üretebiliyor; bu yüzden son PNG'leri `sheet.py`, `zlib` ile ve zaman damgası olmadan yazar. JSON anahtar sırası sabittir. `random` ve saat kullanılmaz.

## Önizleme

Aynı komut `assets/renders/<id>/preview.png` dosyasını da yazar: tüm kareler 4 kat, en yakın komşu yöntemiyle büyütülmüş; üst yarıda mavi, alt yarıda kırmızı takım rengi uygulanmış. İnsan kontrolü içindir, git'e girmez.

## Kabul ölçütleri

Script sonunda ilk beşini kendisi denetler, biri tutmazsa hata koduyla çıkar:

1. Atlas'ta tam 110 kare var ve adlar sözleşmeye uyuyor.
2. İki PNG'nin boyutu aynı ve `meta.size` ile eşleşiyor.
3. Hiçbir kare boş değil; hiçbir karede kenar pikseli opak değil (taşma yok).
4. Alfa yalnızca 0 veya 255; maske renkli sheet'in alt kümesi.
5. Her yönün `idle` karelerinde maske boş değil.
6. Komut iki kez çalıştırılınca `shasum` sonuçları aynı.
7. Önizlemede yönler tablodaki gibi, animasyonlar okunaklı.
8. Kökte `pnpm lint` geçiyor.

## Sınırlar

- Yalnızca `assets/scripts/`, `apps/client/public/assets/champions/barbar/` ve gerekirse `assets/AGENTS.md` (komut bölümü) değişir. `packages/`, `apps/client/src`, `apps/server` ve `balance.json` değişmez.
- Diğer şampiyonlar, yapılar ve efektler bu görevde yok. Barbar onaylanınca ayrı görev olur.
- Dışarıdan indirilen model, doku veya font kullanılmaz.
- Branch: `feat/assets-barbar`. PR açıklamasına `preview.png` ve toplam render süresi eklenir. Merge edilmez, ekip bakar.

## Köy yapıları

Yeni yapı için `balance.json` içindeki `buildings` veya `defenses` anahtarıyla aynı adlı `assets/scripts/structures/<id>.py` modülünü ekle. Depo kökünden tek komutla üret (örnekte `havan` yerine yapı kimliğini yaz).

```sh
blender -b --factory-startup --python-exit-code 1 -P assets/scripts/render_structure.py -- havan
```

- Modülün `build(model, state, frame)` fonksiyonu her karede ortak temel üzerine geometri ekler. `structures/parts.py` içindeki `model.solid` için yerel taban her iki eksende −1 ile +1 arasındadır. Merkez dünya orijinidir. X ve Y ölçüleri sırasıyla `size.w / 2` ve `size.h / 2`, yükseklik küçük kenarın yarısıyla çarpılır.
- `render_common.py` karakterlerle aynı kamera, ışık, palet ve Holdout maskesini kullanır. Kare boyutu tabana göre değişir. Ölçek sabit kalır ve taban merkezi her karede `(0.5, 0.75)` olur.
- Atlas tek satır ve tek açıdır. İlk iki kare `intact_00` ve `destroyed_00` olur. `attack` alanı olan yapılarda (okcu_kulesi ve havan) ardından `attack_00` … `attack_03` gelir. Saldırı 10 fps hızında bir kez oynatılır.
- `apps/client/public/assets/structures/<id>/` altındaki `<id>.png` ve `<id>_mask.png` aynı Phaser atlasını (`<id>.json`) kullanır. İki takımın önizlemesi `assets/renders/<id>/preview.png` dosyasındadır.

### Taban noktası ve elmas genişliği

Karede sol üstten ölçülen `(0.5, 0.75)`, **zemindeki yapı dikdörtgeninin merkezidir**. `balance.json` konumu bu noktaya karşılık gelir. `structures/parts.py` içindeki `Model.foundation` tabanı zeminde `(0, 0, 0)` çevresinde simetrik kurar. `render_common.py` içindeki `setup`, bu orijinin `render_config.py` içindeki `PIVOT` noktasına izdüştüğünü denetler. Ön köşe merkezden `(w + h) * 4` piksel aşağıdadır.

32 × 16 px izdüşümde her iki zemin ekseninde de bir birimin yatay karşılığı 16 pikseldir. Taban elmasının sol uçtan sağ uca genişliği tüm karelerde `(w + h) * 16` ile eşleşir. PNG'lerde pivotun hemen üstündeki satırda ilk ve son opak piksel dahil ölçülmüştür.

| Yapı           | w × h | Taban genişliği |
| -------------- | ----- | --------------: |
| `belediye`     | 4 × 4 |          128 px |
| `altin_madeni` | 3 × 3 |           96 px |
| `oduncu`       | 3 × 3 |           96 px |
| `okcu_kulesi`  | 2 × 2 |           64 px |
| `havan`        | 2 × 2 |           64 px |
| `barikat`      | 2 × 2 |           64 px |
