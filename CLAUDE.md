# MicroWars — Claude kuralları

3 kişilik ekip, 30-40 saatlik hackathon. Proje tanımı, kapsam ve oyun kuralları: **PROJECT.md**.

## Proje kuralları

- Paketler: `packages/shared` (sözleşme), `packages/sim` (deterministik motor), `apps/client` (Phaser), `apps/server` (Colyseus + Prisma), `assets/` (Codex).
- Parçalar: **A = sim**, **B = client**, **C = server** (+ görsel pipeline). Rotasyon: A→B→C→A. Blok 2'de rotasyon yerine sabit roller (TASKS.md): Kutay client (geçiş, baskın), Badu client (köy ekranı) + sim sorumlusu, Burak server (yayın, baskın doğrulama).
- Oyun değerleri yalnızca `packages/shared/data/balance.json`'da. Kodda sihirli sayı yok.
- sim'de determinizm kuralları zorunlu (PROJECT.md). ESLint ihlali yakalar; kuralı kapatma.
- Komutlar (kökte): `pnpm dev`, `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm format`.

## GIT KURALLARI

- main'e asla doğrudan commit veya push yapma.
- Her iş için main'den güncel bir branch aç: feat/<parça>-<iş> (parça: sim, client, server, shared, assets, docs). Örn: feat/sim-hedefleme.
- Küçük ve açıklayıcı commit'ler at. Commit mesajları Türkçe, tek satır özet.
- İş bitince push et ve gh ile PR aç (başlık Türkçe, kısa açıklama + nasıl test edilir). Lint, typecheck ve testler geçmeden merge etme.
- PR'ları küçük tut, en az 2-3 saatte bir merge et. Merge'den önce main'i branch'e çek ve çakışmaları çöz.
- packages/shared veya balance.json şemasını değiştiren her değişiklikten ÖNCE dur ve kullanıcıya sor (diğer parçaları etkiler).
- Merge edilen branch'i sil.
- git push --no-verify asla kullanılmaz. `main` GitHub ruleset'i ile de korunur: PR zorunlu, `ci` yeşil ve branch güncel olmalı, force push ve silme yasak (adminler dahil).

## ÇALIŞMA KURALLARI

- Oturum başında: PROJECT.md, ilgili klasörün CLAUDE.md'si, ilgili docs/handoff dosyası ve TASKS.md okunur.
- PROJECT.md'de olmayan özellik ekleme. Belirsiz bir kural varsa uydurma, kullanıcıya sor.
- Kod ve tanımlayıcılar İngilizce, dokümanlar ve commit'ler Türkçe.
- Kendi parçanın klasörü dışındaki dosyalara dokunma (parça = TASKS.md'deki güncel rolün). Gerekirse kullanıcıya sor.
- Her görev sonunda ilgili docs/handoff dosyasını ve TASKS.md'yi güncelle, kullanıcıya 3-5 satırlık özet ver.
- Codex alt ajanını (codex-rescue) yalnızca kullanıcı açıkça isterse kullan. Kod incelemesi için kullanıcı /codex:review çalıştırır.
- Uzun çıktı verme, gereksiz dosya okuma (kota tasarrufu).
