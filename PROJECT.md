# MicroWars — Proje Tanımı

> Tek doğruluk kaynağı. Burada olmayan özellik eklenmez. Kapsam değişikliği 3 kişinin ortak kararıdır.

## Oyun

2.5D, yatay ekran, web + Android (tek kod tabanı). Tasarım belgesi: **"Meydan ve Köy v0.3"**.

**Çekirdek döngü:** Kadro (5 slot) → Arena tanıtımı → Yerleşim (30 sn) → Otomatik meydan savaşı (oyuncunun tek müdahalesi: 1 özel yetenek) → Geçiş (toparlanma) → Kazanan rakibin köyüne baskın yapar → Sonuç.

**Ayırt edici fikir:** Meydandan sağ kalan askerler baskının kadrosu olur.

**Tasarım sorusu:** Oyuncu "savaşı kazanmak" ile "baskına güçlü ulaşmak" arasında bilinçli tercih yapıyor mu?

## MVP kapsamı (bunun dışına çıkılmaz)

- **1 çağ:** Kabile. 5 şampiyon: Barbar, Okçu, Dev, Goblin, Büyücü. Hedef: zaman kalırsa 15 şampiyona, 3 çağa çıkmak.
- **1 arena:** Açık ova (olay yok). Zaman kalırsa 3 arenaya çıkmak.
- **1 özel yetenek:** Meteor.
- **Online 1v1:** oda kodu ile (biri oda açar, diğeri 6 haneli kodla katılır). Eşleştirme kuyruğu YOK.
- **Baskın:** savunmacının kayıtlı köyüne. Savunmalar: Okçu kulesi, Havan, Barikat. Sabit binalar: Belediye, Altın madeni, Oduncu. Sancak: 2 emir hakkı.
- **Ekonomi:** altın + odun. Misafir girişi (cihaz kimliği). Basit köy ekranı (bakiye, savunma taşıma, 1 yükseltme).

## Kapsam dışı

Çağ geçişi, evrim, XP/unvanlar, arena olayları, eşleştirme kuyruğu, botlar, reklam, mağaza, hesap sistemi, sohbet.

## Oyun kuralları (ilk sürüm; değerler `packages/shared/data/balance.json`'da)

### Kadro

- Aynı şampiyon en fazla 2 slot. Kadro eşleşmeden önce kilitlenir.

### Süreler

- Tanıtım 10 sn, yerleşim 30 sn, savaş en fazla 90 sn, geçiş 10 sn, baskın en fazla 60 sn.

### Yerleşim

- Oyuncu kendi yarı alanına serbest yerleşir, bir slotun askerleri gruplara bölünebilir.
- Rakibin 5 slotu görünür, dizilimi geri sayım bitene kadar gizlidir.
- Yerleşmeyen birlikler varsayılan sıraya konur.

### Zafer

- Rakibin tüm birlikleri ölürse kazanılır.
- Süre dolarsa: her slotta (kalan toplam can / başlangıç toplam canı) oranları toplanır, yüksek olan kazanır.
- Yine eşitse ilk hasarı veren kazanır. Beraberlik yoktur.

### Geçiş (yalnız kazanan)

- Sağ kalanlar eksik canlarının %30'unu iyileştirir.
- Her slotta ölenlerin %25'i (aşağı yuvarla) azami canının %40'ıyla geri döner; dönenler ayrıca iyileşmez.
- Kayıplar sonraki maça taşınmaz.

### Meteor

- Hedef alana 2 sn gecikmeyle düşer, yarıçap 2.5, 140 hasar. Kullanılmayan yetenek baskına taşınmaz.

### Baskın

- Soldaki giriş şeridinden, her slot tek grup halinde, oyuncunun seçtiği anda ve noktada bırakılır.
- Sancak: sahadaki bir slota hedef/konum emri, toplam 2 hak; geçersiz emir hak tüketmez.
- Kazanan baskından vazgeçebilir veya istediği an geri çekilebilir, o ana kadarki ganimet korunur.
- Belediye düşünce fetih bonusu verilir, baskın sürebilir.

### Ekonomi (örnek değerler)

- Meydan zaferi 1000 altın + 500 odun, yenilen 250 altın.
- Baskın ganimeti tesise verilen hasarla orantılı.
- Ganimetin %20'si savunmacıdan gerçek transfer, gerisini sistem üretir.
- Savunmacı maç başına kasasının en fazla %5'ini kaybeder.
- Fetih bonusu 500 altın + 250 odun (sistem).
- Kazanç ve gerçek kayıp raporda ayrı gösterilir.

### Şampiyonlar (çağ: kabile)

| Şampiyon | Kapasite | Can  | Hasar | Aralık (sn) | Menzil | Hız | Davranış | Özel                                                        |
| -------- | -------- | ---- | ----- | ----------- | ------ | --- | -------- | ----------------------------------------------------------- |
| barbar   | 10       | 180  | 32    | 1.2         | 0.8    | 1.0 | melee    | Bina çarpanı 1.2; can %40 altında saldırı hızı +%30         |
| okcu     | 6        | 90   | 22    | 1.0         | 5      | 1.0 | ranged   | —                                                           |
| dev      | 2        | 1200 | 60    | 2.0         | 0.8    | 0.6 | tank     | Baskında savunma yapılarını önceler                         |
| goblin   | 8        | 85   | 15    | 0.7         | 0.6    | 1.6 | raider   | Kaynak tesisine 2.5 kat hasar; kaynağa yaklaşırken hız +%35 |
| buyucu   | 2        | 260  | 70    | 2.2         | 4      | 0.9 | aoe      | Alan yarıçapı 1.5                                           |

Davranış tipleri: `melee`, `ranged`, `tank`, `raider`, `aoe` (ileride `healer`, `siege`, `flying`). **Yeni şampiyon eklemek = balance.json'a kayıt + sprite. Kod değişmez.**

### Yapılar

- **Savunmalar:** okcu_kulesi (can 800, hasar 40, aralık 1.0, menzil 7, tek hedef), havan (can 900, hasar 90, aralık 4.0, menzil 4-10, alan 2.0, 1 sn gecikme), barikat (can 1500, engel).
- **Binalar:** belediye (can 2000), altin_madeni (can 1200), oduncu (can 1200).

## Mimari

- **pnpm workspaces** monorepo, her yerde TypeScript (strict). ESLint + Prettier + Vitest.
- `packages/shared` — tipler, ağ mesaj protokolü, balance şeması (zod) ve `data/balance.json`.
- `packages/sim` — deterministik simülasyon motoru (oyunun beyni). Ekran ve ağ kodu içermez.
- `apps/client` — Phaser + Vite. Android için ileride Capacitor.
- `apps/server` — Node + Colyseus (oda yönetimi, sunucu otoriter meydan savaşı) + PostgreSQL + Prisma.
- `assets/` — Blender kaynakları ve render script'leri (Codex'in alanı). Çıktı sprite'lar `apps/client/public/assets`'e kopyalanır.

**Ağ akışı**

- Meydan savaşını **sunucu** çalıştırır (20 tick/sn), istemcilere 10 Hz durum gönderir. İstemci yalnızca yerleşim, hazır ve yetenek komutu yollar.
- Baskını **istemci** çalıştırır, girdiler sunucuya gider, sunucu aynı simülasyonu yeniden çalıştırıp sonucu doğrular ve kaydeder.

**Koordinatlar**

- Simülasyon 2D mantıksal koordinatlarla çalışır: arena 40x24 birim, oyuncu alt yarı, rakip üst yarı, ortada 4 birim tarafsız.
- İzometrik çizim yalnızca istemcinin işidir.

**Sözleşme**

- Simülasyon tipleri ve `SimEngine` arayüzü: `packages/shared/src/types/`.
- Ağ protokolü (Colyseus mesajları, oda durum alanları): `packages/shared/src/protocol/`.
- Server ve client yalnızca bu arayüze bağlanır; gerçek motor `packages/sim`'den takılır.

## Determinizm kuralları (sim için zorunlu)

- Sabit adım: 1 tick = 50 ms.
- `Math.random`, `Date` ve `performance.now` YASAK; tohumlu RNG (mulberry32, `packages/sim/src/rng.ts`) kullan.
- `Math.sin/cos/atan2` gibi motordan motora farklı sonuç verebilen fonksiyonlar kullanılmaz; yalnızca `+ - * /` ve `Math.sqrt`.
- Birimlerin işlenme sırası her zaman id sırasına göre. Eşit mesafede hedef seçiminde küçük id kazanır.
- Aynı girdi her zaman aynı çıktıyı verir. Bunu bir test (sonuç hash karşılaştırması) garanti eder.
- ESLint bu yasakları `packages/sim/src` içinde hata olarak yakalar.

## Açık sorular (karar bekliyor)

Bu değerler `balance.json`'da **geçici** olarak duruyor ya da henüz tanımlı değil; ekip karar verene kadar uydurulmaz.

1. **Baskın ganimet katsayısı:** `economy.raidLootAtFullDestruction` (tesis tamamen yıkılınca 400 altın / 400 odun) geçici bir değerdir. Belediyenin fetih bonusu dışında ganimet verip vermediği belirsiz.
2. **Köy alanı ölçüleri ve giriş şeridi genişliği:** `VillageLayout` içinde taşınıyor; varsayılan köy yerleşimi ve ölçüleri tanımlı değil.
3. **Yükseltme:** köy ekranındaki "1 yükseltme"nin neyi yükselttiği ve bedeli tanımlı değil.
4. **Varsayılan sıra:** yerleşmeyen birliklerin "varsayılan sırası"nın geometrisi tanımlı değil.
