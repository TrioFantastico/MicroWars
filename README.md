# MicroWars

## MicroWars nedir?

MicroWars, iki oyuncunun karşı karşıya geldiği 2.5D bir strateji oyunudur. **Meydan savaşından sağ çıkan askerler, kazananın rakip köye yapacağı baskının kadrosunu oluşturur.** Bu yüzden birliklerinizi dizerken hem meydanı nasıl kazanacağınızı hem de köye kaç askerle ulaşacağınızı düşünürsünüz.

## Canlı link

[MicroWars’ı oyna](https://microwarsclient-production.up.railway.app)

## Nasıl oynanır?

1. **Kadroyu Değiştir** ile beş kişilik şampiyon kadronuzu kurup kaydedin. Aynı şampiyonu en fazla iki kez seçebilirsiniz.
2. Bir oyuncu **Oda Aç** ile oda kursun. Diğeri **Kodla Katıl** ile altı haneli kodu girsin.
3. Arena tanıtımından sonra birliklerinizi 30 saniye içinde kendi yarı alanınıza dizip **Hazır**’a basın.
4. Meydan savaşı otomatik ilerler. Tek Meteor hakkınızı kullanmak için rakiplerin toplandığı alanı hedefleyin.
5. Kazanırsanız geçiş ekranında baskına gidecek sağ kalan askerlerinizi görün. **Baskına Git** düğmesine basın.
6. Birlik kartlarını köyün giriş şeridine sürükleyin. İki sancak emriyle birliklerinizi yönlendirin, altın madeni ve oduncuya hasar vererek ganimet toplayın.

<!-- Ekran görüntüsü: docs/sunum/baskin.png -->

_Ekran görüntüsü eklenecek._

## Mimari

- `packages/shared` oyun tiplerini, ağ mesajlarını ve denge verilerini (`data/balance.json`) içeren ortak sözleşmedir.
- `packages/sim` aynı girdilerle aynı sonucu üreten deterministik simülasyon motorudur.
- `apps/client` Phaser ile oyunu çizer ve oyuncu komutlarını alır.
- `apps/server` Colyseus ile odaları yönetir, Prisma ile sonuçları PostgreSQL’e kaydeder.

Çevrim içi maçta sunucu meydan savaşını çalıştırır, tarayıcı gelen durumu çizer. Baskında tarayıcı simülasyonu çalıştırıp komutları sunucuya gönderir. Sunucu aynı başlangıç verileri ve komutlarla baskını aynı motorda yeniden oynatarak sonucu doğrular.

![Mimari](docs/sunum/mimari.png)

[Oyun kuralları ve mimari ayrıntıları](PROJECT.md)

## Yerelde çalıştırma

Node.js 24+, pnpm 12 ve Docker gerekir. İlk kurulumda depo kökünde şu komutları çalıştırın.

```bash
pnpm install
cp .env.example .env
docker compose up -d
pnpm --filter @microwars/server db:migrate
pnpm --filter @microwars/server db:seed  # Örnek oyuncular için
```

PostgreSQL çalışırken `pnpm dev` ile [oyunu](http://localhost:5173) ve [sunucuyu](http://localhost:2567/health) birlikte başlatın.

## Ekip

- **Kutay** — İstemcide geçiş ve baskın ekranları
- **Badu** — Köy ekranı ve simülasyon motoru
- **Burak** — Sunucuda baskın doğrulaması ve Railway yayını

## Kullanılan araçlar

TypeScript, Phaser, Colyseus, Prisma, PostgreSQL, Vite, Capacitor, Blender, Railway, Claude Code ve Codex.

Ses efektleri: elevenlabs.io
