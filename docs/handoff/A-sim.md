# HANDOFF — Parça A: sim (packages/sim)

> Her 10 saatin son saatinde ve her görev sonunda güncellenir. Rotasyonda devralan kişi önce bunu okur.

**Son güncelleme:** 2026-12-24, Burak: Kalkancı koruma hedeflemesi (#115, feat/sim-kalkanci). Önceki, 2026-12-22, Badu: karakter altyapısı (#108, feat/sim-karakter-altyapi). Önceki, 2026-12-20, Burak (C): kule hasarı 50, barbar/okçu hızı 1.5, fixture hash'leri (PR #77). Önceki, Badu: meteor gecikmesi 2 → 1.5 sn (feat/balance-meteor-gecikme); havansız köy + hız ×1.3 merge edildi (PR #62, server #60)

## Bitenler

- Kurulum: paket iskeleti, mulberry32 RNG, stableHash, determinizm lint kuralları.
- Meydan motoru `createBattleEngine(balance)` (`src/battle/engine.ts`), `BattleEngine` arayüzünü uygular:
  - `src/battle/units.ts`: MatchInput → id sıralı birimler (oyuncu yerleşimi + `defaultPlacements`, `applyLevel`). Gruptaki askerler 2·unitRadius aralıklı ızgaraya açılır.
  - Eşzamanlı tick: yetenek komutları → tick başı görüntüsü → (görüntüden) meteor isabetleri, birim kararları (hedef, hareket/saldırı), ayrışma → arena sınırı → tüm hasarlar birlikte → ölümler en sonda → zafer → SimFrame. İşleme sırası sonucu etkilemez.
  - Davranış `behavior` alanından: melee/ranged/tank/raider tek hedef, aoe `splashRadius` alanı. Barbar pasifi `lowHpAttackSpeed` trait'inden.
  - Meteor: takım başına `charges` hak, `delay` sonra `radius` içindeki düşmanlara `damage`.
  - Zafer: yok etme → can oranı toplamı → ilk hasar → (ilk hasar belirleyici değilse) tohumlu RNG, nedeni `'tiebreak'`.
- Kural testleri (`src/battle/rules.test.ts`): hedefleme eşitliği (küçük id) ve yakınlık önceliği, zaferin 3 durumu (iki yönde yok etme, can oranı, ilk hasar), ilk hasar belirleyici değilse RNG (hiç hasar yok / aynı tick), meteor (95 hasarın seviye etkisi, yarıçap dışı, dost ateşi yok, hak sınırı, rakibin ayrı hakkı, arena dışı komut hak tüketmez), barbar pasifi (sınır altında kısa aralık, üstünde değişmez). Testler kapasite 1 olan test dengesiyle tek asker kurar; meteor/barbar senaryolarında hız ~0 (hareket sonucu etkilemesin diye).
- Determinizm testi: aynı MatchInput + komutlar iki kez → aynı sonuç ve frame hash'i.
- Simetri testi (`src/battle/engine.test.ts`): y ekseninde aynalı ayna maç (elle ve varsayılan yerleşim) her tick iki takımda aynı sağ kalan sayısını verir.
- `runBattle(balance, input, commands)` (`src/battle/run.ts`): savaşı baştan sona çalıştırır (CLI ve testler kullanır).
- Not: C (Burak) #8 ile `src/validate.ts` ekledi (`validateSquad`, `validatePlacements`; istemci girdisinin kural denetimi, sunucu kullanır). Sim motoru bunlara bağlı değil.
- Şampiyon kilidi (`feat/balance-kilit-acma`, shared): `champions.<id>.unlockCost` (barbar/okçu/goblin 0, dev 1500, büyücü 3000), `economy.startingGold` 1500; `upgrades.champion` kaldırıldı, `upgradeCost` yalnız `'defense'` izini alır. Sim etkilenmez (`applyLevel` aynen).
- Geçiş `transition: TransitionFn` (`src/transition.ts`, testler `src/transition.test.ts`): yalnız kazananın slotları; sağ kalanlar eksik canın `healMissingHpRatio` kadarını iyileştirir, `floor(dead · reviveDeadRatio)` birim `applyLevel` azami canının `reviveHpRatio` katıyla döner (ayrıca iyileşmez), seviye taşınır. Oranlar `balance.transition`'dan.
- Köy doğrulama `validateVillage(village, { ownedLevels }, balance)` (`src/validate.ts`, testler `src/validate.test.ts`): sabit binalar `balance.village.buildings` ile aynı id/tür/konumda ve eksiksiz; her yapı dikdörtgeni köy alanı içinde ve giriş şeridi dışında; yapılar çakışmaz; savunma sayısı `village.maxDefenses` sınırında; savunma seviyesi `ownedLevels[id]`'yi aşmaz (kayıtta olmayan savunma reddedilir). Shared: her yapıya `size: { w, h }` (belediye 4x4, maden/oduncu 3x3, savunmalar 2x2), `village.maxDefenses` (her tür 1), varsayılan okçu kulesi (16,7) → (17,7) (altın madeniyle çakışıyordu).
- Baskın çekirdeği `createRaidEngine(balance)` (`src/raid/engine.ts`, yapılar `src/raid/structures.ts`, `runRaid` `src/raid/run.ts`, testler `src/raid/engine.test.ts`), `RaidEngine` arayüzünü uygular:
  - Kadro TransitionResult'tan: birim id'leri init'te slot sırası + slot içi sırayla, mevcut canlarla; istatistik `applyLevel`. Bırakılmayan birim frame'de yok, savaşa katılmaz.
  - Bırakma (`raidDrop`): slot başına bir kez, tek grup (2·unitRadius ızgara, ilk sıra üstte), nokta x `entryLane.minX..maxX` ve y `0..village.height`; geçersiz komut yok sayılır. Bırakılan birim o tick'te hareket eder.
  - Eşzamanlı tick: bırakmalar (slot sırasıyla) → görüntü → savunma kararları (düşen mermiler + yeni atışlar) ve birim kararları → ayrışma + köy sınırı → tüm hasarlar birlikte (kalan canla sınırlı) → ölüm/yıkım sonda → bitiş → SimFrame (`structures` dolu, `units` yalnız bırakılanlar).
  - Birim hedefi: en yakın yıkılmamış yapı (dikdörtgene mesafe², eşitlikte küçük id, string karşılaştırma); menzil kenardan: `max(0, mesafe − unitRadius)`. Düz çizgide en yakın noktaya yürür; çarpışma/yol bulma yok.
  - Savunma: `attack` alanı olan yapılar; hedef `minRange..range` bandındaki en yakın canlı birim (aynı kenar ölçüsü, eşitlikte küçük id). `impactDelay` 0 ise anında (okçu kulesi), değilse mermi atış anındaki hedef konumuna `secondsToTicks(impactDelay)` sonra düşer (havan); `splashRadius` > 0 ise merkeze uzaklık ≤ yarıçap olan tüm canlı birimler, değilse yalnız hedef. Yıkılan havanın havadaki mermisi yine düşer. Seviye `applyLevel`.
  - Bitiş (aynı tick'te sıra): allDestroyed (barikat dahil tüm yapılar) → attackersDead (tüm birimler bırakıldı ve öldü; boş kadro tick 1'de) → timeout (`raidMaxSeconds`). Belediye düşünce sürer, `townHallDestroyed` true; olay `buildingDestroyed` (structureType belediye). `structureDamage` tüm yapılar (köy sırası), `destroyedStructureIds` yıkım sırası, `loot` şimdilik 0 (PR3).
- Sancak ve geri çekilme (`src/raid/engine.ts`, testler `src/raid/orders.test.ts`; ortak test kurulumu `src/raid/testing.ts`):
  - `raidOrder`: sahada canlı birimi olan slota yıkılmamış yapı veya köy içi (0..width, 0..height) konum. Toplam `raid.bannerOrders` hak; geçersiz emir (inmemiş/ölü slot, bilinmeyen/yıkılmış yapı, köy dışı konum) yok sayılır, hak tüketmez. Aynı tick'te bırakmadan sonra, slot sırasıyla işlenir (aynı tick'te inen slota emir geçerli). Yeni emir eskisinin yerine geçer ve hak tüketir.
  - Emir birim başına tutulur ve otomatik hedeflemenin (PR3'te trait öncelikleri dahil) önüne geçer. Yapı emri: yapı yıkılana kadar onu hedefler. Konum emri: yolda saldırmadan düz yürür; her birimin varış noktası emir noktası + emir anındaki grup merkezine göre konumu (diziliş korunur, köy sınırına kırpılır); birim noktaya `unitRadius` kadar yaklaşınca emir biter.
  - `raidRetreat`: o tick'te biter (o tick simüle edilmez, frame bir öncekinin aynısı, olay yok), reason `retreat`; bırakmadan önce de olur (vazgeçme). O ana kadarki hasar sonuçta.
- Ganimet ve trait'ler (merge edildi, PR #36; `src/raid/engine.ts`, `src/raid/structures.ts`, testler `src/raid/loot.test.ts`):
  - Ganimet (`lootOf`): kaynak tesisinde (`role: resource`) `floor(min(hasar, azami can) / azami can * lootAtFullDestruction)`; belediye ve savunmalar 0. Tesis başına artış her tick `loot` olayıyla (köy sırasıyla) gelir; olaylar toplamı = `RaidResult.loot`. Ham ganimettir (%20 transfer, %5 sınırı, fetih bonusu sunucuda).
  - Yapı hasarı `maxHp − hp` olarak tutulur (toplanmaz): tam yıkımda tam olarak azami can, ganimet tam değer (toplamada 1199.999… → 1499 odun hatası çıkıyordu).
  - Hedef önceliği: `prioritizeDefenses` → `attack` alanı olan savunmalar (barikat atlanır; ayrım isimle değil alanla); `resourceDamage` veya `resourceApproachSpeed` → kaynak tesisleri. Öncelikli yapı kalmadıysa en yakın yapı. Sancak emri önceliklerin önüne geçer.
  - Hasar: `damage · buildingDamageMultiplier` (tüm yapılar), kaynak tesisine ayrıca `resourceDamage.multiplier`. Hız: hedef kaynak tesisiyse `speed · (1 + resourceApproachSpeed.speedBonus)` (yapı emriyle de); konum emrinde bonus yok.
- Grup dizilişi `groupFormation(center, count, team, balance): Point[]` (`src/spatial.ts`, `@microwars/sim`ten dışa açık, testi `src/spatial.test.ts`): meydan yerleşimi, baskın bırakması (takım 0) ve istemci yerleştirme önizlemesi için tek kaynak. 2·unitRadius aralıklı, merkezde ortalı ızgara (ceil(sqrt(count)) sütun, son eksik sıra sola yaslı); dönüş sırası id sırası. Takım 1: sıra ve x aynı, ızgara y'de ters açılır (ilk sıra altta), yani takım 0 konumlarının center.y'ye göre aynası (x, 2·center.y − y). Sınıra kırpma yapmaz. Fixture hash'leri değişmedi.
- Ortak modül `src/spatial.ts`: `gridPositions` (grup ızgarası) ve `separate` (ayrışma) meydan ve baskın için; taşıma öncesi/sonrası 3 meydan fixture'ının sonuç ve frame hash'i aynı.
- CLI: `pnpm --filter @microwars/sim run sim fixtures/<dosya>.json [--balance <dosya>]` → kazanan, neden, süre, slot başına sağ kalan/can, takım başına verilen hasar, sonuç hash'i. Fixture biçimi: `{ name, input: MatchInput, commands: Command[] }`. Örnekler `fixtures/` altında (3 maç). `input` içinde `village` varsa baskın: neden, süre, yapı başına hasar/durum, belediye, ganimet, slot başına sağ kalan, sonuç hash'i (kule hasarı 50, barbar/okçu hızı 1.5: `fixtures/baskin-varsayilan.json`: allDestroyed 32.2 sn, ganimet 2000 altın + 1500 odun, hash deb21b5e; `fixtures/baskin-sancak.json`: aynı + 2 sancak emri, tick 700'de geri çekilme (35 sn), `okcu_kulesi_1` 18 canla ayakta, ganimet 2000 + 1500, hash 0ce015db).

- Denge aracı (merge edildi, PR #38): `pnpm --filter @microwars/sim run denge -- --matches N --seed S [--balance dosya] [--json dosya]`. Hesap `cli/denge-report.ts` (`buildDengeReport`, saf), giriş `cli/denge.ts`, test `cli/denge-report.test.ts` (aynı tohum = aynı rapor hash'i, farklı tohum farklı, rastgele kadrolar `validateSquad`'dan geçer, sayım tutarlılığı).
  - Meydan: tohumlu RNG ile her maçta iki rastgele kadro (slotCount slot, aynı şampiyon en fazla maxSameChampion), ilk arena, varsayılan yerleşim, maç tohumu aynı RNG'den. Şampiyon başına kazanma oranı = o şampiyonu içeren kadroların (maç × takım) zafer oranı; ortalama süre, neden dağılımı, süre dolan oranı (`endTick ≥ battleMaxSeconds`).
  - Meteor: aynı maç takım 0 meteorlu tekrar oynanır. Hedef: ilk temas (ilk `damage` olayı) frame'inde meteor yarıçapında en çok takım 1 birimi toplayan birimin komşularının merkezi; komut temas tick'i + 1. Rapor: takım 0 zafer oranı meteorsuz/meteorlu ve dönen maç sayıları.
  - Baskın: meteorsuz maçın kazananı `transition` sonrası kadroyla varsayılan köye; birimi olan tüm slotlar şerit ortasından (x şerit ortası, y köy yarısı) tick 1'de bırakılır ("tick 0" ilk adım demek; `runRaid` komutu frame.tick'e göre uygular). Rapor: ortalama ganimet, belediye düşme oranı, ortalama süre, neden dağılımı, savunma türü başına baskın başına ortalama hasar ve en çok hasar veren savunma.
  - Baskın şampiyon katkısı (splash PR'ına eklendi, PR #42): şampiyon başına baskına inen slot sayısı, slot başına ortalama yapı hasarı ve ganimet payı (her kaynak tesisinin ganimeti o tesise verilen hasar oranında şampiyonlara bölünür; paylar toplamı = baskın ganimeti, testli). 200 maç, tohum 1, slot başına: okçu 1209 hasar / 393 altın + 335 odun, büyücü 1046 / 486 + 340, barbar 300 / 17 + 42, dev 279 / 5 + 0, goblin 13 / 3 + 14 (goblin ve yakın dövüşçüler tesise ulaşamadan ölüyor).
  - Sabit kadro ve savunma seviyesi (feat/sim-denge-kadro, PR #105): `--kadro a,b,c,d,e` (takım 0), `--rakip ...` (takım 1), `--kule-seviye N` (varsayılan köyün savunmaları, 1..`upgrades.maxLevel`). Kadrolar `validateSquad`'dan geçer; verilmeyen takım rastgele kalır. Seçeneksiz çıktı main ile bayt bayt aynı. Ölçüm (200 maç, tohum 1, barbar,barbar,dev,dev,goblin vs goblin,goblin,okcu,okcu,barbar): takım 0 meydanı %100 kazanıyor; baskın main / A (kule 42, hp ×1.3) / B (40, ×1.5) / C (aralık 1.25, ×1.3) hepsinde %100 tam yıkım ve belediye, ganimet 2000 + 1500; süre sv1 30.1 / 33.0 / 35.6 / 34.1 sn, sv3 32.5 / 36.7 / 42.3 / 36.5 sn.
  - Akıllı bırakma (`--akilli`, merge edildi, PR #46; varsayılan değil): `dropCommands` (`cli/denge-report.ts`). Tank tick 1, melee/ranged/aoe 2 sn, raider 4 sn sonra (`SMART_DROP_DELAY_SECONDS`, araç ayarı, balance değil). Hepsi şerit ortası x; raider y = şerit ortasına en yakın kaynak tesisinin y değeri (varsayılan köyde eşit uzaklık, köy sırasıyla altın madeni), diğerleri köy yarısı. Rapor `smartDrop` alanını taşır. Testli (bırakma komutları, determinizm).
  - 200 maç, tohum 1 (~4 sn): büyücü %61.8, okçu %51.0, dev %50.0, barbar %49.3, goblin %37.9; ort. savaş 27.1 sn, süre dolan %0, neden %99.5 yok etme. Meteor takım 0 zaferini %50.0 → %54.0 (+4 puan; 14 maç lehine, 6 aleyhine döndü). Baskın: ort. 980 altın + 787 odun, belediye %0.5 düştü, ort. 29.7 sn, %95 saldıranlar öldü; havan baskın başına 1159 hasar (okçu kulesi 303).
- Meteor gecikmesi 2 → 1.5 sn (feat/balance-meteor-gecikme, Kutay ve Burak onaylı; hasar 95, yarıçap 2.0 aynı). Ölçüm aşağıda "Blok 3 denge notları"nda. `ayna-meteor` fixture'ı: 22.6 sn takım 0 yok etme.
- Havansız köy + hız ×1.3 (Kutay önerisi, Badu onaylı; merge edildi, PR #62, server #60): `village.maxDefenses` okcu_kulesi 2, havan 0, barikat 1; varsayılan köyde `havan_1` yerine `okcu_kulesi_2` (15,10), `okcu_kulesi_1` (17,7) id'si ve yeri aynı (sunucu seviyeyi id'ye göre koruyor). Havanın balance tanımı, motor kodu ve sprite'ı duruyor. `validateVillage` değişmedi: sınır 0 olan tür zaten `count > max` ile reddediliyor ("havan en fazla 0 tane"); test eklendi. Hızlar: barbar 1.3, okçu 1.3, dev 0.78, goblin 2.08, büyücü 1.17. Baskın fixture'larının köyü yeni varsayılana çevrildi. Denge raporuna meteor isabet başına vurulan birim (`meteor.avgHits`) eklendi.
- aoe yan hedef hasar oranı (merge edildi, PR #42): şampiyona isteğe bağlı `splashDamageRatio` (0-1, yoksa 1). Meydanda ana hedef tam hasar, alandaki diğer düşmanlar `hasar × oran` alır (seviye uygulanmış hasar üzerinden). balance.json değişmedi (büyücüde alan yok, oran 1). Baskında birimler tek hedefe vurduğu için etkisiz.
  - Testler: `src/battle/rules.test.ts` (0.5 iken yan hedef yarı hasar, alan yokken tam), shared şema testi (0-1 dışı reddedilir), `cli/fixtures.test.ts` (3 meydan fixture'ının sonuç + frame hash'i sabit; barbar/okçu hızı 1.5 ile: ayna 2c5d2325 / 27588beb, ayna-meteor c20463c8 / efbc1698 (meteor gecikmesi 1.5), dev-büyücü 855a1208 / cac62669). Kasıtlı davranış değişikliğinde bu hash'ler güncellenir.

## Kalkancı (#115, 1. adım: Koruma)

- `guardAllies` (`radius` 4, merkezden merkeze, kendisi hariç): yakındaki canlı dostlarından birine en yakın canlı düşmanı seçer. Yakında dost yoksa en yakın düşman. Eşitlikte küçük id, `EPSILON` toleransıyla (`skills.ts`'ten dışa açık, motor da onu kullanır). Testler: `src/battle/guardAllies.test.ts`.
- `denge-report.test.ts`: rapor hash'i, listeye Kalkancı eklendiği için değişti; sabit kadrolarda olmayan şampiyonda 0 maç beklenir.
- Kalan: daireyle deneme maçı, meteor kısmı, sprite.

## Yeni karakter özelliği nasıl eklenir

1. Yeni trait türü ve değerleri: `TraitSchema` + `balance.json` (shared değişikliği, önce ekibe sor).
2. `src/battle/skills.ts` içindeki `TRAIT_SKILLS` tablosuna trait türüyle `{ onTick?, chooseTarget? }` ekle. Yalnız meydan motoru kullanır; baskın etkilenmez.
3. `onTick(ctx)`: her tick, canlı birimler için id sırasıyla, kararlardan önce. `ctx`: `tick`, `trait`, `self`, `units` (tick başı görüntüsü, salt okunur), `memory`, `emit`.
4. `chooseTarget(ctx)`: hedef birim id'si veya null. Trait sırasındaki ilk canlı düşman kullanılır, yoksa en yakın düşman.
5. Hafıza birime özeldir, her `init`te boştur: `memory.counters` (sayı), `memory.timers` (bitiş tick'i = `tick + secondsToTicks(saniye)`). Birimin trait'leri hafızayı paylaşır, adları özelliğe özgü seç.
6. Olay: `emit({ skill, phase, ... })`; tick ve unitId'yi motor doldurur, sunucu istemciye iletir.
7. Hasarı, yürüyüşü veya başka birimin hedefini değiştiren kanca yoktur. Örnek testler: `src/battle/skills.test.ts`; fixture hash'leri değişmemeli.

## Blok 3 denge notları

### Meteor gecikmesi (balance.json'a yazıldı: gecikme 1.5)

Hız ×1.3 sonrası meteor katkısı +1.0 puana düşmüştü (birimler daha dağınık, meteor düşene kadar kaçıyor). Hedef: takım 0 kazanma oranına +7-10 puan. 200 maç, tohum 1, hasar 95; meteorsuz takım 0 zaferi %48.5.

| Gecikme | Yarıçap | Meteorlu takım 0 zaferi | Katkı | İsabet başına birim | Dönen (lehine / aleyhine) |
| ------- | ------- | ----------------------- | ----- | ------------------- | ------------------------- |
| 2       | 2.0     | %49.5                   | +1.0  | 3.45                | 7 / 5                     |
| 1.5     | 2.0     | %55.5                   | +7.0  | 5.32                | 18 / 4                    |
| 1.5     | 2.25    | %58.0                   | +9.5  | 6.38                | 23 / 4                    |
| 1.5     | 2.5     | %62.0                   | +13.5 | 7.98                | 31 / 4                    |

- Seçilen: gecikme 1.5, yarıçap 2.0 (+7.0, hedefin alt sınırı; yarıçap denemesi kural gereği gerekmedi, bilgi için ölçüldü). 2.25 hedefin ortasına daha yakın (+9.5); elle oynanınca meteor zayıf kalırsa ilk aday bu.

### Açık denge konuları

- Belediye %35 düşüyor (hedef %15-25). İlk aday belediye canı 2000 → 2500 (kule hasarı değil); baskın elle oynandıktan sonra karar verilecek.
- Goblin meydanda %35.5 kazanıyor; Blok 3'te ele alınacak.

### Havansız köy + hız ×1.3 (bu değişiklik balance.json'a yazıldı)

200 maç, tohum 1, mevcut balance.json; "önce" = havanlı köy + eski hızlar, "sonra" = havan yok + 2. kule (15,10) + hız ×1.3. Baskın değerleri orta / akıllı bırakma. Goblin hasarı = goblin slotu başına yapı hasarı; ganimet = baskın başına ortalama.

| Ölçüm                      | Önce                                                            | Sonra                                                           |
| -------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------- |
| Kazanma oranı              | büyücü %58.5, dev %53.8, okçu %51.0, barbar %50.0, goblin %35.5 | büyücü %57.0, dev %54.9, barbar %52.8, okçu %49.7, goblin %35.5 |
| Ort. savaş süresi          | 28.4 sn                                                         | 24.3 sn                                                         |
| Meteor isabet başına birim | 5.04 (takım 0 zaferi %45.5 → %54.5)                             | 3.45 (%48.5 → %49.5)                                            |
| Belediye düşme             | %1.5 / %3.0                                                     | %35.5 / %33.0                                                   |
| Goblin hasarı              | 10 / 9                                                          | 17 / 32                                                         |
| Ganimet (altın + odun)     | 918 + 818 / 980 + 757                                           | 1592 + 1161 / 1592 + 1063                                       |
| Ort. baskın süresi         | 30.9 / 31.0 sn                                                  | 36.6 / 36.8 sn                                                  |

- 2. kule taraması (hepsi `validateVillage`'dan geçti; belediye düşme orta / akıllı): (15,10) %35.5 / %33.0 (seçildi), (16,10) %36.5 / %33.5, (16,12) %36.5 / %33.5, (15,8) %37.0 / %33.5, (15,12) %36.0 / %34.0, (17,11) %37.5 / %34.0, (17,13) %37.5 / %36.0, (14,10) %39.5 / %38.0, (14,12) %38.5 / %37.0, (17,9) %40.0 / %36.0, (18,9) %42.5 / %37.5, (18,10) %43.0 / %39.0, (19,10) %45.0 / %39.0, (19,13) %43.0 / %40.5, (13,8) %45.0 / %43.5, (20,7) %46.5 / %43.0, (12,10) %48.0 / %46.0, (22,6) %50.0 / %49.0, (10,7) %52.0 / %51.0, (10,10) %53.0 / %49.5, (10,13) %55.5 / %54.5, (20,16) %60.0 / %56.5, (22,14) %60.5 / %57.0, (6,6), (6,10), (6,14), (5,10) %61-65, (25,7), (25,10), (25,13), (26,10) %71.0 / %65.5. (16,8) birinci kuleyle çakışıyor.
- Hedef %15-25'e hiçbir konum inmedi: en iyisi ~%33-35. Havan baskın başına ~1165 hasar veriyordu, ikinci kule tek başına bunu karşılamıyor; iki kule toplam ~1320. Hedefe inmek için konum dışında bir ayar gerekir (ör. kule hasarı/canı veya belediye canı); karar ekibin.
- Hız ×1.3 meydanı kısalttı (28.4 → 24.3 sn) ve birimler ilk temasta daha dağınık: meteor isabet başına 5.04 → 3.45 birim, meteorun takım 0'a etkisi +9.0 → +1.0 puan.
- Fixture'lar: meydan hash'leri güncellendi (yukarıda). Baskın fixture'larında köy artık 31-33 sn'de tamamen yıkılıyor (allDestroyed).

### Önceki ölçümler (havanlı geçici balance, karar değil)

- Denge aracı komutu: `pnpm --filter @microwars/sim run denge -- --matches 200 --seed 1 --balance <geçici>.json [--akilli]`. Geçici balance dosyası yalnız ölçüm içindir, commit edilmez.
- Havan hasarı 70 + büyücü `splashDamageRatio` 0.5 meydanı dengeliyor: en yüksek kazanma oranı büyücü %55.5.
- Ekip görüşü: açıkta duran oduncu bilinçli tasarım; goblin kaynak yağmacısı. Oduncu konumu tercihi (9,17).
- Oduncu tam yıkım hedefi %40-70 (Kutay %40-50, Burak %60-70); oduncu canıyla ayarlanacak.
- Belediye düşme hedefi %15-25; havan konumuyla ayarlanacak.
- Slot kapasitesi 8 → 12 son çare.
- Kesin değerler baskın ekranı bittikten sonra elle oynanarak üç kişiyle seçilecek.

Ölçüm (200 maç, tohum 1, geçici balance: havan hasarı 70, büyücü `splashDamageRatio` 0.5, oduncu (9,17); "orta" = varsayılan bırakma, "akıllı" = `--akilli`; goblin hasarı = goblin slotu başına yapı hasarı, 126 slot; ganimet = baskın başına ortalama altın + odun):

| Deneme | Oduncu canı | Havan   | Bırakma | Oduncu tam yıkım | Goblin hasarı | Ganimet     | Belediye düştü |
| ------ | ----------- | ------- | ------- | ---------------- | ------------- | ----------- | -------------- |
| W      | 2000        | (18,10) | orta    | %98.0            | 978           | 1060 + 1494 | %3.5           |
| W      | 2000        | (18,10) | akıllı  | %98.0            | 1167          | 1055 + 1493 | %0.5           |
| X      | 2400        | (18,10) | orta    | %96.5            | 1054          | 981 + 1488  | %2.0           |
| X      | 2400        | (18,10) | akıllı  | %97.5            | 1340          | 994 + 1489  | %0.0           |
| Y1     | 2400        | (15,10) | orta    | %32.5            | 366           | 199 + 891   | %0.5           |
| Y1     | 2400        | (15,10) | akıllı  | %29.5            | 635           | 129 + 879   | %1.0           |
| Y2     | 2400        | (26,10) | orta    | %100.0           | 1425          | 1933 + 1500 | %15.5          |
| Y2     | 2400        | (26,10) | akıllı  | %100.0           | 1350          | 1923 + 1500 | %13.0          |

- Y1 havanı belediyeden 3 birim batıya (girişe doğru), Y2 4 birim doğuya (köyün arkasına) kaydırır; ikisi de `validateVillage`'dan geçti. Meydan iki satırda da aynı (en yüksek büyücü %55.5).
- Gözlem: oduncunun tam yıkımını oduncu canından çok havanın oduncuyu menziline alıp almadığı belirliyor. 2000 → 2400 can tam yıkımı yalnız ~1 puan düşürüyor; havan (18,10)'da (9,17)'deki oduncuya ulaşamıyor.
- Havan batıya gidince (Y1) giriş ve oduncu havan alanına giriyor, belediye daha az düşüyor; doğuya gidince (Y2) belediye hedefe giriyor (%13-15.5) ama oduncu ve altın madeni hep tam yıkılıyor.
- Ek denemeler (oduncu canı 2400, orta / akıllı bırakma, belediye düştü): (22,15) %13.5 / %11.5, (22,5) %12.5 / %10.5, (26,15) %55.5 / %54.0; üçünde de oduncu %100 yıkıldı. Havan (12,10): oduncu %7.0 / %17.0, belediye %0.5 / %4.5.

- Birim aralığı (`battle.unitRadius` 0.3 → 0.42, merge edildi, PR #52): gruptaki birimler iç içe görünüyordu. Grup ızgara aralığı ayrı bir değer değil, `2·unitRadius` (`src/battle/units.ts`, baskında `src/raid/engine.ts`'deki bırakma ızgarası da aynı), bu yüzden birlikte genişler. İstemcide grup elipsi de `unitRadius`'tan hesaplanır. Ölçüm (0.3 / 0.42):
  - Meydan fixture'ları: ayna 32.6 / 35.3 sn, ikisinde de takım 1 tiebreak; ayna-meteor 29.85 / 29.9 sn, takım 0 yok etme (sağ kalan okçu 4 / 6); dev-büyücü 27.45 / 30.0 sn, takım 0 yok etme.
  - Denge raporu (200 maç, tohum 1, kazanma oranı): büyücü %61.8 / %58.5, okçu %51.0 / %51.0, dev %50.0 / %53.8, barbar %49.3 / %50.0, goblin %37.9 / %35.5. Ort. savaş 27.1 / 28.4 sn, süre dolan %0 / %0.
  - Meteor: isabet başına ortalama vurulan birim 5.71 / 5.04 (200 atış); takım 0 zaferi meteorsuz → meteorlu %50.0 → %54.0 / %45.5 → %54.5.
  - Menzil: meydanda en az bir kez vurabilen birim oranı barbar %95.3 / %95.8, goblin %94.5 / %93.4, dev %99.9 / %99.7 (menzil kenardan ölçüldüğü için büyük yarıçap ulaşmayı zorlaştırmıyor).
  - Baskın fixture'ları: varsayılan aynı sonuç (timeout, 2000 altın + 1500 odun); sancak 715 → 576 odun.

### 2 okçu kulesi: ilk denenecek aday

Geçici balance (commit yok): `unitRadius` 0.42, havan hasarı 70, büyücü `splashDamageRatio` 0.5, oduncu (9,17), `village.maxDefenses.okcu_kulesi` 2, ikinci kule `okcu_kulesi_2` varsayılan köye eklendi. 200 maç, tohum 1; değerler orta / akıllı bırakma. Tüm konumlar `validateVillage`'dan geçti.

| Havan   | 2. okçu kulesi | Belediye düştü | Oduncu tam yıkım | Goblin hasarı (slot başına) | Ganimet (altın + odun)    |
| ------- | -------------- | -------------- | ---------------- | --------------------------- | ------------------------- |
| (26,10) | (9,13)         | %17.5 / %18.5  | %78.0 / %78.5    | 63 / 466                    | 1499 + 1182 / 1495 + 1213 |
| (26,10) | (11,11)        | %13.0 / %15.0  | %68.5 / %74.0    | 235 / 586                   | 1278 + 1170 / 1319 + 1267 |
| (18,10) | (11,11)        | %1.0 / %2.0    | %65.0 / %68.0    | 174 / 546                   | 644 + 1140 / 678 + 1229   |

- Aday: havan (26,10) (belediyenin arkası) + 2. kule (9,13) (barikatla oduncu arası). Belediye hedefte (%15-25), oduncu tam yıkımı hedefin (%40-50) üstünde.
- Oduncuyu en çok (11,11) düşürüyor (iki kaynağın ortası, giriş yolunda), ama hiçbir konum %40-50'ye inmedi: en düşük %65.
- Kule oduncunun hemen yanında (12,16) veya (12,13) iken oduncu %85-93 yıkılıyor: saldıranlar kuleye girmeden oduncuya ulaşıyor.
- İkinci kule goblini çok zayıflatıyor: orta bırakmada slot başına 26-235 yapı hasarı (tek kuleyle ~1000+). Akıllı bırakmada 30-586.
- Diğer denemeler (orta / akıllı, belediye ve oduncu): havan (22,14) veya (22,6) ile belediye %5-13.5; kule (6,17) oduncu %76, belediye %4-17.

## Yarım kalanlar (dosya + nerede kaldı)

- (yok)

## Sıradaki 3 iş

1. Denge turu (`denge` raporuyla): büyücü güçlü, goblin zayıf (baskında slot başına ~17-32 yapı hasarı); havansız köyde belediye %33-35 düşüyor (hedef %15-25), kule/belediye değeri ekiple seçilecek. Değer önerileri kullanıcıya sorulmadan balance.json'a yazılmaz.
2. Sunucu baskın doğrulamasıyla entegrasyon kontrolü (C ile): `runRaid` / `createRaidEngine` + komut kaydı.
3. İstemci baskın sahnesiyle entegrasyon (B ile): frame/olay biçimi, havan fırlatma olayı yok notu.

## Bilinen buglar

- (yok)

## Nasıl çalıştırılır ve test edilir

- `pnpm --filter @microwars/sim test`
- `pnpm --filter @microwars/sim typecheck`
- Lint: kökte `pnpm lint`
- Örnek maç: `pnpm --filter @microwars/sim run sim fixtures/ayna.json`
- Denge denemesi: `pnpm --filter @microwars/sim run sim fixtures/ayna.json --balance <dosya>.json` (zod ile doğrulanır, balance.json değişmez).
- Toplu denge raporu: `pnpm --filter @microwars/sim run denge -- --matches 200 --seed 1 [--balance <dosya>.json] [--json rapor.json] [--akilli]` (göreli yollar `packages/sim`'e göre).

## Verilmiş kararlar ve nedenleri

- Motor sözleşmesi `@microwars/shared` içindeki `SimEngine<TInput, TResult>`; meydan ve baskın ayrı motor (`BattleEngine`, `RaidEngine`), geçiş saf fonksiyon (`TransitionFn`). Neden: üçü farklı girdi/çıktıya sahip, sunucu ve istemci aynı arayüze bağlanıyor.
- Süreler balance.json'da saniye; tick'e `secondsToTicks` (shared) ile çevrilir (en yakına yuvarlar).
- Determinizm yasakları ESLint ile zorlanıyor (`eslint.config.js`).
- Yerleşmeyen askerler için shared'daki `defaultPlacements` kullanılır; sim kendi varsayılan sırasını yazmaz.
- Baskın ganimeti: kaynak tesisinde `min(hasar, azami can) / azami can * lootAtFullDestruction` (balance.buildings). Belediye ganimet vermez, düşünce `townHallDestroyed`.
- Seviye: `MatchInput` slotlarında `level`, köy savunmalarında `level` (yoksa 1). İstatistikler her zaman `applyLevel(stats, level, balance)` ile alınır. `BattleResult`/`TransitionResult` slotlarına `level` yazılır.
- (2026-12-20, kullanıcı onaylı) `balance.battle.unitRadius` (0.3) eklendi (2026-12-20 Blok 3: 0.42 önerildi, merge edildi, PR #52; gruptaki birimler iç içe görünüyordu): ayrışma bu yarıçapla yapılır, menzil kenardan kenara ölçülür (merkez mesafesi − 2·unitRadius). Neden: goblinin 0.6 menzili çaptan küçük; merkezden ölçülse hedefe ulaşamazdı.
- (2026-12-20, kullanıcı onaylı) Meteor yalnız düşmana hasar verir; takım başına hak `abilities.meteor.charges` (1), fazla komut yok sayılır.
- Hedef her tick yeniden seçilir (en yakın canlı düşman, mesafe² ile, eşitlikte küçük id). Saldırılar anında isabet eder (mermi yok). Menzile giren birim o tick saldırmaz, sonraki tick saldırır; ilk saldırı beklemesizdir.
- Aynı tick'teki yetenek komutları varış sırasından bağımsız olsun diye takıma göre sıralanır.
- `step()` önce tick'i artırır; frame.tick işlenen tick'tir (1'den başlar). Savaş bittikten sonra `step()` hata fırlatır.
- Tick teyidi: ilk `step()` tick 1'i işler; bir komut, tick'i `frame.tick`'e eşit olan adımın başında uygulanır (ilk adımda uygulanan komutun tick'i 1). `runBattle` da komutları bu kurala göre dağıtır.
- CLI `cli/` altında (src dışında, `node:fs` kullanır), `tsx --conditions=source` ile çalışır; `cli/tsconfig.json` node tipleriyle ayrı typecheck edilir. Savaş bittikten sonraya düşen komutlar için uyarı yazar.
- İki takım aynı tick'te tükenirse süre dolmuş gibi karar verilir (oranlar 0 = eşit → ilk hasar). Hiç hasar verilmemişse kazanan tohumlu RNG ile seçilir (aşağıdaki karar).
- (2026-12-20, kullanıcı kararı) Eşzamanlı tick: kararlar tick başı görüntüsünden, hasarlar birlikte, ölümler en sonda. Neden: id sırasına göre işleme ayna maçta küçük id'li takıma avantaj veriyordu. Bu tick'te ölen birim de o tick'in saldırısını yapar.
- (2026-12-20, kullanıcı kararı) "İlk hasar" belirleyici değilse (hiç hasar yok veya iki takım ilk hasarı aynı tick'te verdi) kazanan maçın tohumlu RNG'siyle (`MatchInput.seed`, mulberry32) seçilir. Uygulama: motor ilk hasarın tick'ini ve o tick'te hasar veren takımları tutar; tek takımsa o kazanır, değilse `createRng(seed).int(0, 1)`. RNG yalnız bu kararda, tohumdan taze kurulur (başka çekiliş yok). Bu durumda `reason` `'tiebreak'` (shared `BattleEndReason`, #22). Ayna maç artık tohuma göre karar verir.
- (2026-12-20, kullanıcı onaylı, Kutay önerisi; onaylandı ve PR #24 ile merge edildi) Arena dikey: `acik_ova` 24x40, `neutralDepth` 4; takım 1 y 0-18, takım 0 y 22-40. Sim ve shared ölçüyü yalnız balance'tan okur (defaultPlacements, validate, meteor arena kontrolü, clampToArena); testler (sim, shared, sunucu MatchRoom) koordinatları balance.arenas'tan hesaplar (merkez, ön hatlar, yarı ortaları); 24x40 ve 40x24 ile ikisinde de geçtiği doğrulandı. `ayna-meteor` hedefi (11.7, 17.3): tick 140'ta takım 1'in en yoğun noktası (12 birim). Fixture'lar (90 sn sınır): ayna 32.6 sn takım 1 tiebreak (iki takım aynı tick'te tükendi), ayna-meteor 29.85 sn takım 0 yok etme, dev-buyucu-vs-goblin-okcu-barbar 27.45 sn takım 0 yok etme; süre dolarak biten yok.
- Grup ızgarasını ters açma yalnızca sim'de (`src/battle/units.ts`); shared'daki `defaultPlacements` değişmedi.
- `EPSILON` (1e-9) yalnızca kayan nokta toleransıdır: menzil sınırı ve eşit mesafe karşılaştırmasında aynalı konumların yuvarlama farkı sonucu bozmasın diye.
- Takım 1'in grup ızgarası y'de ters açılır (ilk sıra altta); aynalı kadrolar id sırasında da aynalı olur.
- (2026-12-20, kullanıcı kararı) Arena (0..width, 0..height) dışına hedeflenen yetenek komutu yok sayılır ve hak tüketmez. Arena içinde yarı alan kısıtı yok.
- (2026-12-20, kullanıcı kararı) Meteor dengesi: hasar 95 (önce 140 → 75 → 95), yarıçap 2.0 (balance.json + PROJECT.md). Ayna maç + tick 100 meteor: 75 ile 23.85 sn/5 sağ, 95 ile 22.45 sn/10 sağ. 95 hasar seviye 1 okçuyu (90) ve seviye 1-2 goblini (85 / 93.5) öldürür; seviye 2+ okçu (99 / 108) ve seviye 3 goblin (102) hayatta kalır.
- Baskına özel trait'ler (prioritizeDefenses, resourceDamage, resourceApproachSpeed) meydanda etkisizdir.
- (2026-12-20, ekip onaylı) Şampiyonlar altınla yükseltilmez, altın kilit açar (`unlockCost`). `SquadSlot.level` kalır (ileride çağ kademesi), sunucu şimdilik hep 1 doldurur; sim seviyeyi yine `applyLevel` ile uygular. Kilit kontrolü sunucuda (`ENFORCE_CHAMPION_LOCKS`), balance.json'da alanı yok.
- Geçiş: kazananın her slotu sonuçta kalır (hiç birimi kalmayan slot `units: []`, `revived: 0`). `units` sırası: önce iyileşen sağ kalanlar (BattleResult sırasıyla), sonra dönenler. Can değerleri yuvarlanmaz (sim kayan noktayla çalışır). Dönenlerin azami canı slot seviyesine göre `applyLevel` ile hesaplanır. Girdi değiştirilmez.
- (2026-12-20, kullanıcı kararı) Köy geometrisi: yapı konumu dikdörtgenin merkezi, boyut `balance.{buildings,defenses}.<tür>.size`; kodda boyut veya kare varsayımı yok. Kenar teması çakışma değildir (yalnız pozitif alanlı kesişme); sol kenar `entryLane.maxX`'e değebilir. Sahip olunan seviyeler yapı id'sine göre gelir (`Record<id, Level>`, sunucu `Village.defenses` kaydından). Sonuç temizlenmiş kopya: köy ölçüsü balance'tan, sabit binalarda `level` yok, savunmalarda `level` (yoksa 1). İlk hatada durur; hata metni Türkçe. Balance şemasının kendi köy denetimi (merkez noktası) daha gevşektir; asıl geometri denetimi `validateVillage`'dadır ve varsayılan köy testte bundan geçer.
- (2026-12-20, kullanıcı kararı) Baskında yapılar hareketi engellemez (çarpışma, yol bulma yok). Barikat yalnız yüksek canlı yapıdır, en yakın yapı kuralıyla oyalar; `blocksMovement` alanı shared şema ve balance.json'dan kaldırıldı.
- (2026-12-20, kullanıcı kararı) `townHallDestroyed` için yeni SimEvent yok: `buildingDestroyed` (structureType belediye) + `RaidResult.townHallDestroyed`.
- (2026-12-20, kullanıcı kararı) Barbarın `buildingDamageMultiplier`'ı tüm yapılara; dev (`prioritizeDefenses`) yalnız `attack` alanı olan savunmaları önceler (barikat hariç). Sancak emri trait önceliklerinin önüne geçer; yapı yıkılana veya konuma varılana kadar sürer (PR2-3).
- B için not: havan atışının (fırlatma) ayrı olayı yok; isabet `damage` olayıyla (sourceId yapı id'si) gelir.
- Oyuncu yerleşiminde slot kapasitesini aşan sayı kırpılır, geçersiz slot yok sayılır (asıl doğrulama sunucuda).
