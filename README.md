# Scrye

**Türkçe** · [English](README.en.md)

Verisi senin klasöründe, okunur dosyalarda duran; hesap, bulut ve şifre istemeyen bir masaüstü
nakit akışı uygulaması. Tekrarlı gelir ve giderlerden gün gün bakiyeyi hesaplar ve "ay sonunda
eksiye düşer miyim?" sorusunu takvim üzerinde cevaplar.

İsim _scrying_'den gelir: aynaya bakıp geleceği görmek.

![Almanak: ay takvimi, her günün kalemleri ve gün sonu bakiyesi, üstte 90 günlük bakiye çizgisi](docs/img/almanak.png)

> Web demosu (sahte veri, hiçbir şey kaydedilmez): <!-- demo-link --> _henüz yayında değil._

## Neden

Bütçe uygulamalarının çoğu geçmişi sınıflandırır: geçen ay nereye ne gitti. Scrye ileriye
bakar: kira 5'inde, maaş 1'inde, kart ekstresi 21'inde çıkıyorsa ayın 28'inde hesapta para
kalıyor mu?

- **Yerel öncelikli.** Hesap açılmaz, sunucu yoktur. Uygulama hiçbir dış adrese istek atmaz:
  CSP yalnız uygulamanın kendisine izin verir, fontlar pakettedir, telemetri yoktur. Bu,
  `src/privacy.test.ts` ile hem kaynakta hem derlenmiş pakette denetlenir.
- **Veri okunur dosyalarda.** Her düzenli kalem bir Markdown notu, hesaplar ve ayarlar YAML,
  gerçekleşen işlemler aylık CSV. Klasörü Obsidian, Notepad ya da Excel ile açabilir, git ile
  sürümleyebilir, istediğin eşitleme klasörüne koyabilirsin. Uygulama olmasa da veri okunur.
- **Önce tahmin.** Bugünkü bakiye, düzenli kalemler, kart ekstreleri ve aylık değişken harcama
  bütçesinden günlük bakiye serisi çıkar; ilk eksi gün ve en düşük nokta önceden görünür.
- **Gizlilik modu.** Göz düğmesi ya da `Ctrl H` tüm tutarları `•••• ₺` yapar; ekran paylaşırken
  işe yarar.

## Özellikler

- **Almanak.** Ay takvimi: her günün kalemleri, gün sonu bakiyesi, eksi günler kırmızı. Üstte
  30/60/90 günlük bakiye çizgisi (Ufuk), sağda önümüzdeki ödemeler; kutucuğu işaretlemek ödemeyi
  deftere yazar (bildirimde **Geri al** var).
- **Pano.** Takvimin altında açık ayın planlanan/gerçekleşen özeti, sonraki ayın tahmini (kesin
  giderler + değişken bütçe) ve kategori dağılımı.
- **Defter.** Günlük harcamayı pencere açmadan yazma; bugün/hafta/ay toplamı, "ay sonuna kadar
  günde ne kadar harcayabilirim", kategori başına aylık sınır ve 12 aylık yıl tablosu.
- **Düzenli.** Gelirler, faturalar, sabit giderler, abonelikler ve taksitler gruplarıyla; her
  grubun aylık ve yıllık yükü.
- **Kredi kartı ekstresi.** Kesim ve son ödeme günü tanımlı kartta harcama, yapıldığı gün değil
  düştüğü ekstrenin son ödeme gününde bakiyeden çıkar. Taksitli alımlar sonraki ekstrelere
  bölünür.
- **Senaryo.** "Bunu 12 taksitle alırsam?" Hiçbir şey kaydedilmeden etkisi bakiye çizgisinde
  ikinci, kesik bir çizgi olarak görünür.
- **Banka ekstresi CSV içe aktarma.** Ayırıcı ve başlık satırı bulunur, sütunlar tahmin edilip
  eşlenir, Türkçe tutar biçimi (`1.234,56 TL`) ve Borç/Alacak sütunları okunur; aynı işlem iki
  kez eklenmez.
- **Yedek ve aktarma.** Klasörün `.zip` kopyası ya da parolayla şifreli `.scrye` dosyası
  (PBKDF2-SHA256 600.000 tur + AES-256-GCM, WebCrypto; parola unutulursa yedek açılamaz). Geri
  yüklemeden önce önizleme (yeni, aynı, çakışan dosyalar). Dışa aktarma: JSON ve Excel uyumlu
  CSV.
- **İki dil.** Dosya ve alan adları Türkçe ya da İngilizce yazılabilir (`kurallar/` ya da
  `rules/`, `tutar` ya da `amount`).
- `Ctrl K` komut menüsü.

| Pano                                                                        | Düzenli                                                               |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| ![Pano: ay özeti, sonraki ay tahmini, kategori dağılımı](docs/img/pano.png) | ![Düzenli: gruplara ayrılmış tekrarlı kalemler](docs/img/duzenli.png) |
| **Defter**                                                                  | **Defter'de harcama yazmak**                                          |
| ![Defter: hızlı harcama girişi ve kategori tablosu](docs/img/defter.png)    | ![Tutar, not, kategori, Deftere yaz](docs/img/defter.gif)             |

## Veri klasörü

```
Scrye/
  scrye.yaml                    ← şema sürümü, dil, hitap, para birimi, bütçeler
  hesaplar.yaml                 ← nakit, banka, kart (kesim ve son ödeme günü)
  kurallar/kira.md              ← her düzenli ya da tek seferlik kalem bir not
  kurallar/spor.md
  islemler/2026/2026-12.csv     ← gerçekleşen işlemler, ay başına bir dosya
  .scrye/yedek/                 ← şema göçünden önce alınan yedekler
```

Bir kalem, frontmatter'ı olan sıradan bir Markdown notudur (`examples/ornek-veri/kurallar/kira.md`):

```markdown
---
ad: Kira
tur: gider
tutar: "15000.00"
hesap: banka
kategori: Ev
tekrar: aylik
baslangic: 2026-01-05
gunler: [5]
istisnalar:
  - tarih: 2027-01-05
    tutar: "16500.00" # yıllık zam
---

Ev sahibi: IBAN notu burada değil, bankada kayıtlı.
```

Alanların tamamı, hafta sonu ve ay sonu kuralları, CSV sütunları:
[docs/veri-formati.md](docs/veri-formati.md).

## Mimari

```mermaid
flowchart TB
  subgraph WebView["WebView (React 19 + TypeScript)"]
    UI["ui/<br/>Almanak, Defter, Düzenli, Pano"]
    IO["io/<br/>yedek, banka CSV, dışa aktarma"]
    CORE["core/ (saf TS)<br/>money · date · recurrence · card · forecast"]
    STORE["storage/<br/>Store: ayrıştırma, doğrulama, çakışma denetimi"]
    ADAPTER{{"StorageAdapter<br/>list · read · write · remove · watch"}}
    TA["TauriAdapter"]
    MA["MemoryAdapter<br/>web demosu ve testler"]
  end
  subgraph Rust["src-tauri (Rust)"]
    CMD["storage.rs komutları<br/>safe_relative_path · resolve · write_atomic"]
    WATCH["dosya izleyici<br/>notify, 300 ms debounce"]
    TR["transfer.rs<br/>yedek kaydet / içe al"]
  end
  DIR[("Veri klasörü<br/>.md · .yaml · .csv")]

  UI --> CORE
  UI --> STORE
  UI --> IO
  IO --> CORE
  STORE --> CORE
  STORE --> ADAPTER
  ADAPTER --> TA
  ADAPTER --> MA
  TA -- "invoke (IPC)" --> CMD
  IO -- invoke --> TR
  CMD --> DIR
  DIR -.-> WATCH
  WATCH -- "değişen yollar (olay)" --> TA
```

- **`src/core/`** saf TypeScript: React'e, Tauri'ye ve `Date` ayrıştırmasına bağlı değil. Para,
  tarih, tekrar motoru, kart ekstresi ve tahmin burada.
- **`src/storage/`** dosyaları okur, hataları satır numarasıyla üretir, yazarken yorumları ve
  bilinmeyen alanları korur. Diske dokunmaz; `StorageAdapter` arayüzünü kullanır.
- **`TauriAdapter`** masaüstünde Rust komutlarını çağırır; **`MemoryAdapter`** aynı arayüzü
  bellekte uygular. Web demosu ve testler böylece aynı `Store` kodunu çalıştırır.
- **Diske yalnız Rust erişir.** Her yol `safe_relative_path` ile denetlenir (yalnız ASCII harf,
  rakam, `.`, `_`, `-`; `..`, mutlak yol ve ters bölü yok), uzantı `.md`/`.yaml`/`.csv` ile
  sınırlıdır ve var olan en yakın üst klasör `canonicalize` edilerek klasör dışına çıkan sembolik
  bağ ya da junction reddedilir. Aynı yol kuralı TypeScript tarafında da vardır, iki tarafta da
  testlidir.

## Mühendislik notları

- **Float yok.** Her tutar tam sayı kuruştur. Dosyadaki `"12500.00"` metni düzenli ifadeyle
  parçalanıp kuruşa çevrilir, `parseFloat` kullanılmaz; taksite bölmede kuruş farkı son taksite
  eklenir. Dışa aktarılan JSON'da bile tutarlar metindir.
- **Kendi RRULE alt kümesi.** Hazır RRULE kütüphaneleri JS `Date` ve saat dilimiyle çalışır ve
  iki yerel ihtiyacı doğrudan karşılamaz: "ayın 31'i, o ay yoksa son günü" (RFC 5545 böyle
  tarihleri atlar) ve "hafta sonuna düşen ödemeyi cumaya ya da pazartesiye kaydır". Scrye'nin
  motoru takvim günlerini gün numarasıyla hesaplar ve yalnız gereken alt kümeyi uygular: ayın
  günleri (`son` dahil), haftanın günleri, her N hafta/ay/yıl, bitiş tarihi, tekrar sayısı, tek
  bir tekrarı atlama, tutarını ya da gününü değiştirme.
- **Nominal tarih ve gerçek tarih.** Her tekrarın iki tarihi vardır: kuralın takvimindeki
  _nominal_ gün (tekrarın kimliği) ve paranın gerçekten hareket ettiği gün (kaydırma ya da elle
  taşıma sonrası). Ödenen işlem kurala `kalem + nominal` ile bağlanır; kural sonradan değişse de
  geçmiş bozulmaz.
- **YAML `failsafe` şemasıyla okunur.** Her skaler metin olarak gelir: `15000.00` float'a,
  `2026-01-05` `Date`'e dönüşmez, `no` `false` olmaz. Tipleri uygulama kendisi doğrular. Yazarken
  mevcut belge düzenlenir; yorumlar, alan sırası ve bilinmeyen alanlar korunur.
- **Bozuk dosya yalnız kendini bozar.** Hatalı dosya `kurallar/kira.md, 4. satır: geçersiz tutar`
  gibi bildirilir, kullanılmaz ve üstüne yazılmaz; diğer dosyalar çalışmaya devam eder.
- **Dosya izleyici ve çakışma denetimi.** Rust tarafı klasörü izler ve değişen yolları 300 ms
  debounce ile arayüze bildirir; dışarıda düzenlenen dosya kendiliğinden yeniden yüklenir.
  Uygulama yazmadan önce dosyayı yeniden okur; bu arada değişmişse yazmaz (`ConflictError`) ve
  veriyi yeniden yükler.
- **Güvenli yazma.** Önce aynı klasörde geçici dosya, `sync_all` ile diske zorlama, sonra hedefin
  yerine koyma: elektrik kesilse de dosya yarım kalmaz.
- **Testler.** 20 dosyada 500'ü aşkın Vitest birim testi (tekrar motoru, para, kart ekstresi,
  tahmin, ayrıştırma ve yazma, banka CSV'si, yedek), Rust tarafında yol denetimi ve güvenli yazma
  testleri, gerçek pencereye CDP ile bağlanan bir duman testi. CI tip, lint, biçim, kapsamlı test ve
  derlemeyi; Rust tarafında `cargo fmt`, `clippy -D warnings` ve `cargo test`'i çalıştırır.
- **Güvenlik taraması:** [docs/guvenlik-taramasi-2026-12-13.md](docs/guvenlik-taramasi-2026-12-13.md).

## Kurulum

[Releases](https://github.com/Quifea/scrye/releases) sayfasından işletim sistemine uygun paketi
indir: Windows (`-setup.exe` ya da `.msi`), Linux (`.AppImage` ya da `.deb`), macOS (evrensel
`.dmg`, deneysel).

**Paketler imzasızdır** (kod imzalama sertifikası yok), bu yüzden ilk açılışta işletim sistemi
uyarı verir:

- **Windows:** SmartScreen "Windows bilgisayarınızı korudu" der. **Ek bilgi → Yine de çalıştır**.
- **macOS:** Gatekeeper ilk açılışı engeller. Finder'da uygulamaya sağ tık → **Aç**, ya da
  Terminal'de `xattr -dr com.apple.quarantine /Applications/Scrye.app`.
- **Linux:** AppImage'a çalıştırma izni ver (`chmod +x Scrye_*.AppImage`), sonra çalıştır.

Dosyanın bu deponun Releases sayfasından geldiğinden emin ol.

İlk açılışta **Belgeler/Scrye klasörünü kullan** ya da **Başka klasör seç**, ardından hitap ve
şu anki toplam bakiye sorulur. Seçim hatırlanır.

**Kapatma:** pencereyi X ile kapat; uygulama tepsiye gizlenmez, tamamen kapanır.

## Kaynaktan çalıştırma

Gereksinimler: Node.js 22+, Rust (stable) ve
[Tauri önkoşulları](https://tauri.app/start/prerequisites/) (Windows'ta WebView2 ve MSVC Build
Tools).

```sh
npm install          # ilk seferde
npm run tauri dev    # masaüstü penceresini açar (ilk derleme birkaç dakika sürer)
```

Denemek için `examples/ornek-veri` klasörünün bir **kopyasını** seçebilirsin (aslını değil:
uygulama içine yazar). Terminalde çalışırken `Ctrl+C` da uygulamayı kapatır.

Tarayıcıda arayüz önizlemesi: `npm run dev` → `http://localhost:1420` (örnek veri bellekte;
`?bos` boş klasörle ilk açılış, web demosunda da; `?bugun=2026-12-11` sabit gün).

**Ne denenmeli:** Almanak'ta yaklaşan bir ödemenin kutucuğunu işaretle; adına tıklarsan tutarı
düzeltip işaretlersin. Klasördeki bir dosyayı (ör. `kurallar/kira.md`) başka bir editörde
değiştirip kaydet, pencere kendiliğinden güncellenir. Tutarı bozarsan (`1,500.00`) hata satır
numarasıyla görünür; düzeltince geri gelir.

```sh
npm test                     # birim testleri (Vitest)
npm run coverage             # kapsam raporu
npm run check                # tip + lint + biçim + test, CI ile aynı
npm run smoke                # duman testi: gerçek pencere + Playwright (yalnız Windows)
cd src-tauri && cargo test   # Rust: yol denetimi, güvenli yazma
npm run build:demo           # web demosu (bellek adaptörü, sahte veri) → dist-demo/
```

Duman testi uygulamayı geçici bir örnek klasörle açar (`SCRYE_DATA_DIR`), WebView2'ye CDP ile
bağlanır ve okuma, dış değişiklik, yazma ve bozuk dosya senaryolarını dener. Pencere odak almaz,
ekrana tuş gönderilmez; ekran görüntüleri `e2e/out/` altına düşer.

**Paketleme:** `npm run tauri build` → `src-tauri/target/release/bundle/`. `v*` etiketi
gönderildiğinde (ya da Actions'tan elle) `.github/workflows/release.yml` paketleri üretip
**taslak** bir GitHub Release'e yükler; taslak elle yayımlanır.

## Lisans

[MIT](LICENSE)
