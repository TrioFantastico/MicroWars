# Yayın: Railway

Sunucu (`apps/server`) ve Postgres, Railway'de tek projede çalışır. İmaj `apps/server/Dockerfile`'dan derlenir. Yayındaki adres: https://microwarsserver-production.up.railway.app (2026-12-20).

**`apps/server/railway.json` artık kullanılmıyor:** Railway bu dosyanın desteğini kaldırdı ("Config as Code is deprecated"), yolu servise girilemiyor. Ayarlar doğrudan sunucu servisinde durur; dosyayı değiştirmek yayını etkilemez. İstemcinin statik yayını: aşağıdaki "İstemci" bölümü.

## Kurulum

1. **Proje:** Railway → New Project → Deploy from GitHub repo → bu repo. İlk derleme ayarlar tamamlanmadan başlarsa başarısız olabilir, sorun değil.
2. **Postgres:** projede Create → Database → PostgreSQL. Servis adı `Postgres` kalsın; aşağıdaki başvuru bu adı kullanır.
3. **Sunucu servisi → Settings:**
   - Root Directory: boş (depo kökü). Derleme `packages/`'a ihtiyaç duyar.
   - Builder: Dockerfile, yolu `apps/server/Dockerfile`
   - Build Command ve Start Command: boş. Railway'in önerdiği `pnpm ... start` kalırsa Dockerfile'ın açılış sırasını ezer, migration'lar çalışmaz.
   - Healthcheck Path: `/health`, süre 120 sn
   - Restart Policy: On Failure, en fazla 5 deneme; kopya sayısı 1
   - Watch Paths: `/apps/server/**`, `/packages/**`, `/package.json`, `/pnpm-lock.yaml`, `/pnpm-workspace.yaml`, `/tsconfig.base.json`, `/.dockerignore`
   - Branch: `main`
4. **Sunucu servisi → Variables:** aşağıdaki tablo.
5. **Sunucu servisi → Settings → Networking → Generate Domain.** Port sorulursa Railway'in verdiği `PORT`'u seç.
6. **Deploy**, sonra denetim: `curl https://<alan-adı>/health` → `{"status":"ok"}`

## Değişkenler

| Değişken                   | Zorunlu | Değer                                                                           |
| -------------------------- | ------- | ------------------------------------------------------------------------------- |
| `DATABASE_URL`             | evet    | `${{Postgres.DATABASE_URL}}`                                                    |
| `SESSION_SECRET`           | evet    | `openssl rand -hex 32` çıktısı. Değişirse açık oturumlar düşer.                 |
| `CLIENT_ORIGIN`            | evet    | İstemci adresi, yol olmadan: `https://oyun.example.com`. Birden çoksa virgülle. |
| `ENFORCE_CHAMPION_LOCKS`   | hayır   | `true`: kilitli şampiyonlu kadro reddedilir. Varsayılan kapalı.                 |
| `RATE_LIMIT_GUEST_PER_MIN` | hayır   | IP başına dakikada yeni misafir hesabı sınırı. Varsayılan 30.                   |
| `PORT`                     | —       | Railway verir, elle girme.                                                      |
| `NODE_ENV`                 | —       | Dockerfile `production` yapar, elle girme.                                      |

- Android (Capacitor) uygulamasının adresi varsayılan ayarla `https://localhost`'tur; `CLIENT_ORIGIN`'e eklendi (2026-12-20).
- Şu anki `CLIENT_ORIGIN`: `http://localhost:5173,https://microwarsclient-production.up.railway.app,https://localhost`. Yerel geliştirme de yayındaki sunucuya bağlanabilsin diye `localhost` kalır.

## İstemci (statik site)

Adres: https://microwarsclient-production.up.railway.app. Aynı projedeki `@microwars/client` servisi, `deploy/client.Dockerfile` ile `apps/client`'ı derler; çıkan dosyaları Caddy sunar (`deploy/client.Caddyfile`).

- **Settings:** Root Directory boş; Builder Dockerfile, yolu `deploy/client.Dockerfile`; Build Command ve Start Command boş (Railway'in önerdiği `pnpm ... dev` kalırsa Caddy yerine geliştirme sunucusunu başlatmaya çalışır); Healthcheck Path `/`, süre 60 sn; Branch `main`.
- **Watch Paths:** `/apps/client/**`, `/packages/**`, `/deploy/**`, `/package.json`, `/pnpm-lock.yaml`, `/pnpm-workspace.yaml`, `/tsconfig.base.json`. `packages` gerekli: baskın istemcide de oynatılır, `balance.json` ve sim iki tarafta aynı sürümde olmalı.
- **Variables:** `VITE_SERVER_URL=wss://microwarsserver-production.up.railway.app`. Derlemede pakete gömülür: değişince yeniden başlatmak yetmez, yeniden derlenmeli. Yoksa derleme durur. `VITE_` ile başlayan her değer tarayıcıda görünür, gizli bilgi koyma.
- **Adres değişirse** sunucunun `CLIENT_ORIGIN`'i de güncellenmeli; yoksa misafir girişi ve oda bağlantısı reddedilir.
- **Railpack kullanılmaz:** kökteki `.dockerignore`'u uygular, o dosya `apps/client`'ı dışarıda bırakır; derleme hata vermeden boş geçer. `client.Dockerfile`'ın ignore dosyası ayrıdır (`deploy/client.Dockerfile.dockerignore`).

Yerelde deneme (kökte), sonra http://localhost:8080:

```bash
docker build -f deploy/client.Dockerfile --build-arg VITE_SERVER_URL=ws://localhost:2567 -t microwars-client .
docker run --rm -p 8080:80 microwars-client
```

## Onay bekleyen yayınlar

Batu veya Kutay `main`'e merge edince Railway yayını kendiliğinden başlatmaz, `NEEDS_APPROVAL` durumunda bekletir (ör. PR #62). Onaylanana kadar eski sürüm yayında kalır.

- **Onaylamak için:** Railway hesabı projeye bağlı olan kişi (Burak) panelde `honest-flexibility` → `@microwars/server` → Deployments altında bekleyen yayını açıp onaylar. Her servis ayrı onaylanır.
- **CLI ile:** bekleyen onay yerine `main`'in son commit'i doğrudan yayınlanabilir: `railway redeploy -s @microwars/server -e production --commit <tam SHA> -y`

## Güvenli sürüm

- Güvenli sürüm: `guvenli-1` (`b015e60`), 2026-12-20.
- Aktif deploy ID'leri: server `b3e96db5-95c5-4b50-a2fd-1b7819645bc2` (`8ec422d`; #100 sunucuyu değiştirmediği için Railway atladı), client `ffbece27-3fa3-496b-9906-d62aea052d6b` (`b015e60`).
- Geri dönüş: Railway'de ilgili serviste o deploy > Redeploy.

## Açılışta ne olur

Ortam denetimi → `prisma migrate deploy` → sunucu. Biri başarısızsa sunucu açılmaz, `/health` yanıt vermez ve Railway eski sürümü yayında tutar; neden deploy loglarında yazar. Migration'lar geri alınmaz: eski sürüme dönülürse veritabanı yeni şemada kalır.

## Sınırlar

- **Tek kopya:** odalar sunucunun belleğindedir, kopya sayısı 1 kalmalı.
- **Her yayın süren maçları bitirir.** Demo sırasında `main`'e merge etme ya da otomatik yayını kapat.

## Yerelde deneme

Kökte, `docker compose up -d` açıkken:

```bash
docker build -f apps/server/Dockerfile -t microwars-server .
docker run --rm -p 4000:4000 -e PORT=4000 \
  -e DATABASE_URL=postgresql://microwars:microwars@host.docker.internal:5432/microwars \
  -e SESSION_SECRET=$(openssl rand -hex 32) \
  -e CLIENT_ORIGIN=http://localhost:5173 \
  microwars-server
```

Linux'ta ayrıca `--add-host=host.docker.internal:host-gateway` gerekir.
