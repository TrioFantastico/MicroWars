# HANDOFF — Parça B: client (apps/client)

> Her görev sonunda güncellenir. Devralan kişi önce bunu, sonra `apps/client/CLAUDE.md` ve PROJECT.md'yi okur.

**Son güncelleme:** 2026-12-20, devir için sadeleştirildi (PR 1-9 merge edildi), KutaySerhat + Claude

## 5 dakikada durum

Meydan savaşı uçtan uca çalışıyor: Menü → (Oda aç / Kodla katıl / Antrenman) → Tanıtım → Yerleşim → Savaş → Sonuç. Online'da sahneyi sunucunun `phase`'i sürer; antrenmanda sim tarayıcıda çalışır. Geçiş, baskın ve köy ekranları **yok**: online'da savaş bitince Sonuç'ta kalınır.

## Bitenler

- **Akış ve UI** (`flow/`, `scenes/`, `ui/`): sahne zinciri, `PhaseScene` iskeleti (başlık, sayaç, İleri), Kadro ekranı yalnız Menü'den, kadro localStorage'da (`flow/savedSquad.ts`). Renkler bakış açısına göre: kendi mavi/yeşil, rakip kırmızı (`ui/side.ts`).
- **İzometrik arena** (`iso/`): 2:1 izdüşüm, takım 1 için alan çevrilir (her oyuncu kendi yarısını altta görür). Arena ölçüsü balance.arenas'tan, ekranda x 128-1152, y 64-576 kutusuna oturur.
- **Yerleşim** (`placement/`, `PlacementScene`): karttan sürükle, Böl / basılı tut ile bölme, Geri Al, Hazır.
- **Savaş** (`battle/`): `BattleSource` arayüzü; `LocalSimSource` (antrenman) ve `ServerSource` (online). `FrameBuffer` bir kare geriden lerp ile çizer. Alt şeritte slot sayıları + can oranı, ortada Meteor butonu (sürükle-bırak hedefleme, `MeteorView`).
- **Online** (`net/`): Colyseus 0.18 SDK, misafir girişi, oda kodu. Yeniden bağlanma ve sayfa yenilenince maça dönüş (`net/resumeStore.ts`, `StatusScene` bandı).
- **Sprite'lar** (`sprites/`): Boot, balance'taki her şampiyon için `public/assets/champions/<id>/` atlasını dener; yoksa birim daire görünür. Yeni şampiyon = yalnızca dosya koymak. 5 yön + aynalama, takım rengi maskesi.
- **Okunurluk** (`battle/unitLook.ts`): ölçek 0.8, ayak gölgesi + own/enemy halkası, yüklemede üretilen 1 px kontur, id'ye göre parlaklık ve animasyon kayması, derinlik gölgesi.

## Sıradaki 3 iş

1. **Geçiş ekranı** (TASKS Blok 2): sunucu `transition` mesajıyla `TransitionResult` yollar (iyileşen / geri dönen birimler, PROJECT.md "Geçiş"). Ekran slot başına sağ kalan + dönen sayısını gösterir; kazanana "Baskın yap / Vazgeç" (`raidDecision { raid }`). Kaybeden yalnızca bekler. Şu an `flow/onlinePhase.ts` geçiş/baskın aşamasında Sonuç'ta bırakıyor; `ONLINE_PHASE_SCENE`'de sahne verilecek.
2. **Baskın sahnesi** (TASKS Blok 2): sunucu `raidStart` ile `RaidInput` yollar; istemci baskını `@microwars/sim` ile yerelde oynatır (LocalSimSource benzeri yeni bir kaynak), komutları toplar ve sonunda `raidSubmit { commands }` yollar; sunucu doğrular, `report` (`MatchReport`) gelir. Köy 30x20, giriş şeridi solda (x 0-3): slotu şeride sürükleyip bırakma, sancak (2 emir hakkı), geri çekilme butonu. Yapı boyutları balance'taki `size` alanından okunur (sabit yazma).
3. **Köy ekranı** (TASKS Blok 3): bakiye, savunma taşıma, şampiyon kilidi açma, savunma yükseltme. HTTP uçları: `GET /me`, `GET/PUT /me/village`, `POST /me/village/upgrade`, `POST /champions/unlock`. Köy doğrulaması sim'de (`validateVillage`); kaydetmeden önce istemcide de çağır. Kadro ekranı yalnızca açık şampiyonları sunmalı.

## Bilinen sınırlar

- Rapor ekranı yok: online'da Sonuç yalnızca savaş sonucunu gösterir, `report` dinlenmiyor.
- Kopukken gelen kendi 'cast' olayı kaçarsa o meteor hakkı istemcide düşmez (sim fazla komutu yok sayar, zararsız).
- Sayfa yenilenince saat farkı ölçülmez (fark 0 varsayılır); sahneyi sunucu değiştirdiği için zararsız.
- Can çubuğu oranı şampiyon seviyesini bilmez; seviye >1 gelince %100'ü geçebilir.
- `ENFORCE_CHAMPION_LOCKS` açıksa kayıtlı kadroda kilitli şampiyon olabilir → sunucu reddeder, "kadro geçersiz" hatası.
- Bundle ~1.9 MB (Phaser); şimdilik sorun değil, Capacitor'da bakılacak.

## Nasıl çalıştırılır

```bash
pnpm install
cp .env.example .env          # VITE_SERVER_URL=ws://localhost:2567
docker compose up -d          # PostgreSQL (online için gerekli)
pnpm dev                      # client http://localhost:5173 + server :2567
```

- Yalnız istemci: `pnpm --filter @microwars/client dev`; kontroller `build` / `typecheck` / `test`.
- Antrenman (sunucusuz): Menü → Antrenman (geliştirmede her zaman, üretimde `?antrenman=1`).
- Geliştirme parametreleri: `?team=1` (takım 1 görünümü, antrenman), `?olcek=0.7` (sprite ölçeği), `?device=2` (ikinci oyuncu kimliği).

## İki pencereyle online deneme

1. `docker compose up -d` ve `pnpm dev` çalışsın; http://localhost:2567/health yanıt versin.
2. Pencere 1: http://localhost:5173 → Oda aç → ekrandaki kodu kopyala.
3. Pencere 2: http://localhost:5173/?device=2 → Kodla katıl → kodu gir. (Aynı tarayıcıda farklı kimlik için `?device=2` şart.)
4. İki pencerede yerleş → Hazır → savaş, meteor dene → Sonuç.
5. Yeniden bağlanma: savaşta bir pencereyi yenile (maça dönmeli) veya kapat (diğerinde "Rakibin bağlantısı koptu" bandı).
6. İki ayrı bilgisayar: sunucuyu tünelle aç (ör. `cloudflared tunnel --url http://localhost:2567`), kök `.env`'de `VITE_SERVER_URL=wss://<ad>.trycloudflare.com`.

## Önemli kararlar (değiştirmeden önce oku)

- Phaser 4 (4.3): Phaser 3 örnekleri doğrulanmadan kullanılmaz. Çözünürlük 1280x720, `Scale.FIT`, `pixelArt: true`.
- İstemci oyun kuralı hesaplamaz; can, hasar, sonuç sim'den veya sunucudan. Oyun değerleri yalnızca balance.json'da; görsel sabitler (süre, ölçü) dosyanın başında adlandırılmış sabit.
- UI ayrı kamerada (`PhaseScene.ui` + `uiCamera`); yeni UI nesneleri `this.ui`'a, arena nesneleri `arenaView`'e eklenir ve UI kamerası onları `ignore` eder.
- Derinlik ekranY'den (`iso/depth.ts`); container çocukları depth'e göre kendiliğinden sıralanmaz → `arenaView.sort('depth')`.
- Sprite yükleme önce JSON'u fetch edip doğrular (Vite, olmayan dosyaya 200 + index.html döndürüyor).
- Can ve durum ara değerlenmez, ulaşılan kareden alınır; ölüm görseli `death` olayıyla başlar.
- Meteor butonu: 'cast' veya red gelmezse 3 sn sonra geri açılır (sim geçersiz komutu sessizce yok sayar).
- Sürükleme eşiği ekran pikseliyle (`scale.displayScale`), küçük ekranda bölme paneli açılabilsin diye.
- Online oda tek maçlık: Sonuç'ta Tekrar Oyna yalnızca antrenmanda.
- Grup gösterimi: sim dışa açık diziliş vermiyor; yerleşimde grup tek elips + "şampiyon sayı".
