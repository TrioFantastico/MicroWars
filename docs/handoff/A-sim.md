# HANDOFF — Parça A: sim (packages/sim)

> Her 10 saatin son saatinde ve her görev sonunda güncellenir. Rotasyonda devralan kişi önce bunu okur.

**Son güncelleme:** (tarih, saat, kim)

## Bitenler

- Kurulum: paket iskeleti, mulberry32 RNG, stableHash, determinizm lint kuralları.

## Yarım kalanlar (dosya + nerede kaldı)

- (yok)

## Sıradaki 3 iş

1. Birim oluşturma: MatchInput → id sıralı birimler (yerleşim + varsayılan sıra).
2. Hedefleme ve hareket (en yakın düşman, eşitlikte küçük id).
3. Saldırı, ölüm, zafer kuralları + determinizm hash testi.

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
