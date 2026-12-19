# HANDOFF — Parça A: sim (packages/sim)

> Her 10 saatin son saatinde ve her görev sonunda güncellenir. Rotasyonda devralan kişi önce bunu okur.

**Son güncelleme:** 2026-12-20, Blok 1, A (Claude ile)

## Bitenler

- Kurulum: paket iskeleti, mulberry32 RNG, stableHash, determinizm lint kuralları.
- Meydan motoru `createBattleEngine(balance)` (`src/battle/engine.ts`), `BattleEngine` arayüzünü uygular:
  - `src/battle/units.ts`: MatchInput → id sıralı birimler (oyuncu yerleşimi + `defaultPlacements`, `applyLevel`). Gruptaki askerler 2·unitRadius aralıklı ızgaraya açılır.
  - Tick sırası: yetenek komutları → zamanı gelen meteorlar → birimler id sırasıyla (hedef, hareket/saldırı) → ayrışma → arena sınırı → zafer → SimFrame.
  - Davranış `behavior` alanından: melee/ranged/tank/raider tek hedef, aoe `splashRadius` alanı. Barbar pasifi `lowHpAttackSpeed` trait'inden.
  - Meteor: takım başına `charges` hak, `delay` sonra `radius` içindeki düşmanlara `damage`.
  - Zafer: yok etme → can oranı toplamı → ilk hasar.
- Determinizm testi: aynı MatchInput + komutlar iki kez → aynı sonuç ve frame hash'i.

## Yarım kalanlar (dosya + nerede kaldı)

- (yok)

## Sıradaki 3 iş

1. CLI: `pnpm --filter @microwars/sim run sim fixtures/<dosya>.json` + örnek fixture'lar (`feat/sim-cli`).
2. Kural testleri: hedefleme eşitliği, zaferin 3 durumu, meteor (hak + dost ateşi yok), barbar pasifi (`feat/sim-testler`).
3. Geçiş (`TransitionFn`): %30 iyileşme, ölenlerin %25'i %40 canla döner (`feat/sim-gecis`).

## Bilinen buglar

- (yok)

## Nasıl çalıştırılır ve test edilir

- `pnpm --filter @microwars/sim test`
- `pnpm --filter @microwars/sim typecheck`
- Lint: kökte `pnpm lint`

## Verilmiş kararlar ve nedenleri

- Motor sözleşmesi `@microwars/shared` içindeki `SimEngine<TInput, TResult>`; meydan ve baskın ayrı motor (`BattleEngine`, `RaidEngine`), geçiş saf fonksiyon (`TransitionFn`). Neden: üçü farklı girdi/çıktıya sahip, sunucu ve istemci aynı arayüze bağlanıyor.
- Süreler balance.json'da saniye; tick'e `secondsToTicks` (shared) ile çevrilir (en yakına yuvarlar).
- Determinizm yasakları ESLint ile zorlanıyor (`eslint.config.js`).
- Yerleşmeyen askerler için shared'daki `defaultPlacements` kullanılır; sim kendi varsayılan sırasını yazmaz.
- Baskın ganimeti: kaynak tesisinde `min(hasar, azami can) / azami can * lootAtFullDestruction` (balance.buildings). Belediye ganimet vermez, düşünce `townHallDestroyed`.
- Seviye: `MatchInput` slotlarında `level`, köy savunmalarında `level` (yoksa 1). İstatistikler her zaman `applyLevel(stats, level, balance)` ile alınır. `BattleResult`/`TransitionResult` slotlarına `level` yazılır.
- (2026-12-20, kullanıcı onaylı) `balance.battle.unitRadius` (0.3) eklendi: ayrışma bu yarıçapla yapılır, menzil kenardan kenara ölçülür (merkez mesafesi − 2·unitRadius). Neden: goblinin 0.6 menzili çaptan küçük; merkezden ölçülse hedefe ulaşamazdı.
- (2026-12-20, kullanıcı onaylı) Meteor yalnız düşmana hasar verir; takım başına hak `abilities.meteor.charges` (1), fazla komut yok sayılır.
- Hedef her tick yeniden seçilir (en yakın canlı düşman, mesafe² ile, eşitlikte küçük id). Saldırılar anında isabet eder (mermi yok). Menzile giren birim o tick saldırmaz, sonraki tick saldırır; ilk saldırı beklemesizdir.
- Aynı tick'teki yetenek komutları varış sırasından bağımsız olsun diye takıma göre sıralanır.
- `step()` önce tick'i artırır; frame.tick işlenen tick'tir (1'den başlar). Savaş bittikten sonra `step()` hata fırlatır.
- İki takım aynı tick'te tükenirse süre dolmuş gibi karar verilir (oranlar 0 = eşit → ilk hasar). Hiç hasar verilmemişse (pratikte olmaz) takım 0 kazanır.
- Baskına özel trait'ler (prioritizeDefenses, resourceDamage, resourceApproachSpeed) meydanda etkisizdir.
- Oyuncu yerleşiminde slot kapasitesini aşan sayı kırpılır, geçersiz slot yok sayılır (asıl doğrulama sunucuda).
