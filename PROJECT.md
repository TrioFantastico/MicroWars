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
- **Baskın:** savunmacının kayıtlı köyüne. Savunmalar: Okçu kulesi ×2, Barikat (havan tanımlı ama kullanılmıyor). Sabit binalar: Belediye, Altın madeni, Oduncu. Sancak: 2 emir hakkı.
- **Ekonomi:** altın + odun. Misafir girişi (cihaz kimliği). Basit köy ekranı (bakiye, savunma taşıma, şampiyon kilidi açma, savunma yükseltme).

## Kapsam dışı

Çağ geçişi (ileride: çağ atlayınca statlar ve görünüm otomatik artar; level alanı çağ kademesi olur), evrim, XP/unvanlar, arena olayları, eşleştirme kuyruğu, botlar, reklam, mağaza, hesap sistemi, sohbet.

## Oyun kuralları (ilk sürüm; değerler `packages/shared/data/balance.json`'da)

### Kadro

- Aynı şampiyon en fazla 2 slot. Kadro eşleşmeden önce kilitlenir.

### Süreler

- Tanıtım 10 sn, yerleşim 30 sn, savaş en fazla 90 sn, geçiş 10 sn, baskın en fazla 60 sn.

### Yerleşim

- Oyuncu kendi yarı alanına serbest yerleşir, bir slotun askerleri gruplara bölünebilir.
- Rakibin 5 slotu görünür, dizilimi geri sayım bitene kadar gizlidir.
- Yerleşmeyen birlikler varsayılan sıraya konur: tank en ön sıra, melee ikinci sıra, raider/aoe/ranged arka sıra. Her slotun kalan askerleri tek grup olur; her sıra oyuncunun yarı alanında genişlik boyunca eşit aralıkla ortalanır. Sıralar yarı alanın derinliğini 3 eşit banda böler (bant ortası). Uygulama: `defaultPlacements` (`packages/shared/src/rules`).

### Zafer

- Rakibin tüm birlikleri ölürse kazanılır.
- Süre dolarsa: her slotta (kalan toplam can / başlangıç toplam canı) oranları toplanır, yüksek olan kazanır.
- Yine eşitse ilk hasarı veren kazanır. İlk hasar belirleyici değilse (hiç hasar yok ya da iki takım aynı tick'te vurdu) kazanan maçın tohumuyla (`MatchInput.seed`) deterministik seçilir; sonuç nedeni `tiebreak`. Beraberlik yoktur.

### Geçiş (yalnız kazanan)

- Sağ kalanlar eksik canlarının %30'unu iyileştirir.
- Her slotta ölenlerin %25'i (aşağı yuvarla) azami canının %40'ıyla geri döner; dönenler ayrıca iyileşmez.
- Kayıplar sonraki maça taşınmaz.

### Meteor

- Hedef alana 1.5 sn gecikmeyle düşer, yarıçap 2.0, 95 hasar. Yalnız rakip birimlere vurur. Takım başına 1 hak (`charges`); arena dışına hedeflenen komut yok sayılır ve hak tüketmez. Kullanılmayan yetenek baskına taşınmaz.

### Baskın

- Soldaki giriş şeridinden, her slot tek grup halinde, oyuncunun seçtiği anda ve noktada bırakılır.
- Sancak: sahadaki bir slota hedef/konum emri, toplam 2 hak; geçersiz emir hak tüketmez.
- Kazanan baskından vazgeçebilir veya istediği an geri çekilebilir, o ana kadarki ganimet korunur.
- Belediye düşünce fetih bonusu verilir, baskın sürebilir.
- Dev, baskında yalnız saldıran savunmaları (attack alanı olan) önceler; barikatı atlar.

### Ekonomi (örnek değerler)

- Meydan zaferi 1000 altın + 500 odun, yenilen 250 altın.
- Baskın ganimeti tesise verilen hasarla orantılı: altın madeni tam yıkımda 2000 altın, oduncu tam yıkımda 1500 odun; kısmi hasarda (verilen hasar / azami can) oranında.
- Belediye ganimet vermez, yalnızca fetih bonusu verir.
- Ganimetin %20'si savunmacıdan gerçek transfer, gerisini sistem üretir.
- Savunmacı maç başına kasasının en fazla %5'ini kaybeder. Sınır devreye girince saldıranın ganimeti azalmaz, farkı sistem öder. Sınır altın ve oduna ayrı uygulanır, meydan ödülü eklendikten sonraki kasaya göre hesaplanır; kesirler aşağı yuvarlanır.
- Fetih bonusu 500 altın + 250 odun (sistem).
- Kazanç ve gerçek kayıp raporda ayrı gösterilir.

### Köy

- Alan 30x20 birim, giriş şeridi solda (x 0-3); şeride yapı konamaz.
- Sabit binalar (taşınamaz): belediye (22,10), altin_madeni (14,5), oduncu (14,15).
- Varsayılan savunmalar (taşınabilir): okcu_kulesi_1 (17,7), okcu_kulesi_2 (15,10), barikat_1 (8,10).
- Konum yapı dikdörtgeninin merkezidir; boyutlar `balance.json` → `buildings` / `defenses` içinde `size: { w, h }` (belediye 4x4, altin_madeni ve oduncu 3x3, savunmalar 2x2). Savunma türü başına sınır `village.maxDefenses` (okcu_kulesi 2, barikat 1, havan 0; havanlı köy geçersiz).
- Yapılar köy alanı içinde kalır ve birbirine kenardan değebilir; yalnız üst üste binme çakışmadır. Doğrulama: `validateVillage` (sim).
- Veri: `balance.json` → `village`; yeni köy: `createDefaultVillage`.

### Yükseltmeler

- Şampiyon yükseltmesi yok. Altın kilitli şampiyonları açar: barbar, okçu, goblin başta açık; dev 1500, büyücü 3000 altın (`balance.json` → `champions.<id>.unlockCost`, 0 = başta açık).
- Yeni oyuncu 1500 altınla başlar (`economy.startingGold`).
- Kilit kontrolünü sunucu `ENFORCE_CHAMPION_LOCKS` ortam değişkeniyle yönetir (balance.json'da alanı yok).
- Savunma seviyesi odunla yükselir: seviye 2 için 1500, seviye 3 için 3000 (`upgrades.defense`).
- Her seviye +%10 can ve hasar (toplamsal: seviye 2 = +%10, seviye 3 = +%20), en fazla seviye 3.
- Yardımcılar: `upgradeStatMultiplier`, `upgradeCost` (savunma), `applyLevel` (istatistiklere seviye uygular; şampiyonlarda `SquadSlot.level` için de kullanılır).
- Seviyeler sim girdisinde taşınır: kadro slotu (`SquadSlot.level`, sunucu şimdilik hep 1 doldurur; ileride çağ kademesi) ve köy savunması (`VillageStructure.level`).

### Şampiyonlar (çağ: kabile)

| Şampiyon | Kapasite | Can  | Hasar | Aralık (sn) | Menzil | Hız  | Davranış | Özel                                                                                                             |
| -------- | -------- | ---- | ----- | ----------- | ------ | ---- | -------- | ---------------------------------------------------------------------------------------------------------------- |
| barbar   | 10       | 180  | 32    | 1.2         | 0.8    | 1.5  | melee    | Bina çarpanı 1.2; can %40 altında saldırı hızı +%30                                                              |
| okcu     | 6        | 90   | 22    | 1.0         | 5      | 1.5  | ranged   | —                                                                                                                |
| dev      | 2        | 1200 | 60    | 2.0         | 0.8    | 0.78 | tank     | Baskında savunma yapılarını önceler                                                                              |
| goblin   | 8        | 85   | 15    | 0.7         | 0.6    | 2.08 | raider   | Kaynak tesisine 2.5 kat hasar; kaynağa yaklaşırken hız +%35                                                      |
| buyucu   | 2        | 260  | 70    | 2.2         | 4      | 1.17 | aoe      | Alan yarıçapı 1.5                                                                                                |
| kalkanci | 4        | 550  | 24    | 1.4         | 0.8    | 1.0  | tank     | Koruma: 4 birim içindeki dostlarından birine en yakın düşmana saldırır, yoksa en yakın düşmana; bina çarpanı 0.7 |

Davranış tipleri: `melee`, `ranged`, `tank`, `raider`, `aoe` (ileride `healer`, `siege`, `flying`). **Yeni şampiyon eklemek = balance.json'a kayıt + sprite. Kod değişmez.**

### Yapılar

- **Savunmalar:** okcu_kulesi (can 800, hasar 50, aralık 1.0, menzil 7, tek hedef), havan (köyde kullanılmıyor, `maxDefenses` 0; tanım ve motor kodu duruyor: can 900, hasar 90, aralık 4.0, menzil 4-10, alan 2.0, 1 sn gecikme), barikat (can 1500; yüksek canlı oyalayıcı yapı, hareketi engellemez).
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

- Simülasyon 2D mantıksal koordinatlarla çalışır: arena 24x40 birim (genişlik 24, yükseklik 40; dikey), oyuncu alt yarı, rakip üst yarı, ortada 4 birim tarafsız.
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

## Koordinat düzeni

Orijin sol üst: x sağa, y aşağı doğru artar. Arenada takım 0 alt yarı (y 22-40), takım 1 üst yarı (y 0-18). Köyde giriş şeridi solda.

## Kapatılan açık sorular (2026-12-20)

1. **Baskın ganimeti:** tesis bazlı tam yıkım değeri (altın madeni 2000 altın, oduncu 1500 odun), hasarla orantılı. Belediye ganimet vermez, yalnızca fetih bonusu (500 altın + 250 odun, sistem). Gerçek transfer %20 ve %5 kasa koruması aynen.
2. **Köy:** 30x20, giriş şeridi x 0-3, sabit binalar ve varsayılan savunma konumları yukarıda.
3. **Yükseltmeler:** savunma (odun) seviyesi; +%10 can ve hasar, en fazla seviye 3; bedel 1500 / 3000. Şampiyon yükseltmesi 2026-12-20 kararıyla kaldırıldı (bkz. 7).
4. **Varsayılan yerleşim sırası:** tank ön, melee orta, raider/aoe/ranged arka; genişlikte eşit aralıklı, ortalanmış.
5. **Branch koruması:** GitHub ücretsiz planı özel repoda izin vermiyor. Hackathon sonunda repo public yapılınca açılacak. O zamana kadar tek koruma yerel pre-push hook'u.
6. **Seviyelerin simülasyona taşınması:** `MatchInput` içindeki her kadro slotu (`SquadSlot.level`) ve `RaidInput` köyündeki her savunma (`VillageStructure.level`) seviye taşır (1-3, yoksa 1). Seviye istemciden alınmaz, sunucu kayıttan doldurur. Baskın kadrosu için seviye `BattleResult` ve `TransitionResult` slotlarında da taşınır. Çarpan: `applyLevel`.
7. **Şampiyon kilidi (2026-12-20, ekip onaylı):** şampiyonlar altınla yükseltilmez; altın kilitli şampiyonları açar (`unlockCost`: barbar 0, okçu 0, goblin 0, dev 1500, kalkancı 2500, büyücü 3000). Başlangıç altını 1500 (`economy.startingGold`). `SquadSlot.level` kalır (ileride çağ kademesi), sunucu şimdilik hep 1 doldurur. Kilit kontrolü sunucuda `ENFORCE_CHAMPION_LOCKS` ortam değişkeniyle açılıp kapanır.

## Açık sorular (karar bekliyor)

Şu an yok.
