# packages/sim — Deterministik simülasyon (Parça A)

## Sorumluluk

Meydan savaşı, geçiş ve baskın kurallarının tek uygulaması. `@microwars/shared`'daki `SimEngine` arayüzünü uygular (`BattleEngine`, `RaidEngine`, `TransitionFn`). Sunucu meydanı, istemci baskını, sunucu baskın doğrulamasını aynı kodla çalıştırır.

## Klasör yapısı

```
src/
  index.ts             dışa açılan API
  rng.ts               mulberry32 tohumlu RNG (tek rastgelelik kaynağı)
  hash.ts              determinizm testleri için stableHash
  determinism.test.ts  RNG + aynı girdi = aynı hash testi
  spatial.ts           ortak grup ızgarası ve ayrışma
  battle/              meydan motoru (birimler, tick, zafer, runBattle)
  raid/                baskın motoru (bırakma, yapılar, savunmalar, sancak, geri çekilme, bitiş, runRaid)
  transition.ts        geçiş (TransitionFn)
  validate.ts          kadro, yerleşim ve köy doğrulama
```

Planlanan: `raid/` içinde ganimet ve baskın trait'leri.

## Komutlar

- `pnpm --filter @microwars/sim test` (izleme: `pnpm --filter @microwars/sim exec vitest`)
- `pnpm --filter @microwars/sim typecheck`

## Sınırlar

- Ekran, ağ, Node veya zaman kodu YOK: Phaser, Colyseus, `node:*`, `Date`, `performance`, `setTimeout` yasak (ESLint yakalar).
- `Math.random`, `Math.sin/cos/atan2/pow/...` yasak; yalnızca `+ - * /` ve `Math.sqrt` (+ `floor/min/max/abs` gibi kesin işlemler).
- Birimler her tick id sırasıyla işlenir; eşit mesafede küçük id kazanır.
- Tüm değerler `balance` parametresinden okunur; şampiyon adına göre `if` yazılmaz, davranış (`behavior`) ve `traits` üzerinden çalışılır.
- Her yeni kural için test; determinizm testi (aynı girdi iki kez → aynı `stableHash`) her zaman geçmeli.
- Ekonomi (gerçek transfer, %5 sınırı) sim'in değil sunucunun işidir; sim ham ganimeti verir.
