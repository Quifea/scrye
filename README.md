# Scrye

Yerel dosyalarla çalışan, hesap ve şifre istemeyen bir nakit akışı tahmin uygulaması.
Tekrarlı gelir ve giderlerden günlük bakiyeyi hesaplar ve eksiye düşeceğin günü önceden gösterir.

İsim _scrying_'den gelir: aynaya bakıp geleceği görmek.

> Durum: **Faz 2, dosya katmanı.** Asıl arayüz henüz yok; açılan pencere seçtiğiniz veri
> klasörünü okuyan bir önizlemedir. Yol haritası için proje notlarına bakın.

## Gereksinimler

- Node.js 22+
- Rust (stable) ve [Tauri önkoşulları](https://tauri.app/start/prerequisites/) (Windows'ta WebView2 ve MSVC Build Tools)

## Çalıştırma

```sh
npm install          # ilk seferde
npm run tauri dev    # masaüstü penceresini açar (ilk derleme birkaç dakika sürer)
```

İlk açılışta **Belgeler/Scrye klasörünü kullan** ya da **Başka klasör seç**, ardından hitap ve
şu anki toplam bakiye sorulur. Denemek için `examples/ornek-veri` klasörünün bir kopyasını
seçebilirsiniz (aslını değil: uygulama içine yazar). Seçim hatırlanır.

Tarayıcıda arayüz önizlemesi: `npm run dev` → `http://localhost:1420` (örnek veri bellekte;
`?bos` boş klasörle ilk açılış, `?bugun=2026-12-11` sabit gün).

**Ekranlar:** **Almanak** (ay takvimi, her günün kalemleri ve gün sonu bakiyesi, eksi günler
kırmızı; sağda önümüzdeki günler), **Kalemler** (tekrarlı ya da tek seferlik gelir/gider),
**İşlemler** (gerçekleşenler), **Hesaplar** (hesaplar, kategoriler, değişken bütçe).
`Ctrl K` komut menüsünü açar.

**Ne denenmeli:** Almanak'ta yaklaşan bir ödemenin kutucuğunu işaretleyin (bildirimde **Geri al**
var); adına tıklarsanız tutarı düzeltip işaretlersiniz. **Kalemler → Gider** ile ayın günlerini
seçip sonraki 5 tarihi canlı görün. Klasördeki bir dosyayı (ör. `kurallar/kira.md`) Notepad ya da
Obsidian'da değiştirip kaydedin, pencere kendiliğinden güncellenir. Tutarı bozun (`15.000,00`),
hata satır numarasıyla görünür; düzeltince geri gelir.

**Kapatma:** pencereyi X ile kapatın; uygulama tepsiye gizlenmez, tamamen kapanır.
Terminalde çalışıyorsa `Ctrl+C` da kapatır.

## Kurulum ve dağıtım

`v*` etiketi gönderildiğinde (ya da Actions'tan elle) `.github/workflows/release.yml` paketleri
üretip **taslak** bir GitHub Release'e yükler: Windows (NSIS `-setup.exe` ve `.msi`), Linux
(`.AppImage` ve `.deb`), macOS (evrensel `.dmg`, deneysel). Taslak elle yayımlanır.

Yerelde paket: `npm run tauri build` → `src-tauri/target/release/bundle/` (Windows'ta `nsis/`
ve `msi/`).

**Paketler imzasızdır.** Windows SmartScreen "Tanınmayan uygulama" uyarısı verir (**Ek bilgi →
Yine de çalıştır**). macOS Gatekeeper ilk açılışı engeller (Finder'da sağ tık → **Aç**, ya da
`xattr -dr com.apple.quarantine /Applications/Scrye.app`). Linux'ta AppImage'a çalıştırma izni
verin (`chmod +x`). Dosyanın sizin Release'inizden geldiğinden emin olun.

## Test ve kontrol

```sh
npm test             # birim testleri (Vitest)
npm run coverage     # kapsam raporu
npm run check        # tip + lint + biçim + test, CI ile aynı
npm run smoke        # duman testi: gerçek pencere + Playwright (yalnız Windows)
cd src-tauri && cargo test   # Rust: yol denetimi, güvenli yazma
```

Duman testi uygulamayı geçici bir örnek klasörle açar (`SCRYE_DATA_DIR`), WebView2'ye CDP ile
bağlanır ve okuma, dış değişiklik, yazma ve bozuk dosya senaryolarını dener. Pencere odak almaz,
ekrana tuş gönderilmez; ekran görüntüleri `e2e/out/` altına düşer.

## Çekirdek motor (`src/core/`)

Saf TypeScript; React, Tauri ya da `Date` ayrıştırmasına bağlı değil.

| Modül        | Ne yapar                                                                                                                                                                                                                                                               |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `money`      | Para tam sayı kuruş. `"12500.00"` metnini float kullanmadan okur, `tr-TR` biçimler, taksite böler (kalan son taksite).                                                                                                                                                 |
| `date`       | `YYYY-MM-DD` takvim günleri; gün numarası aritmetiğiyle ay sonu, hafta günü, gün/ay ekleme. Saat dilimi tuzağı yok.                                                                                                                                                    |
| `recurrence` | Tekrar motoru: ayın günleri (1, 5, 6, son gün), haftanın günleri, her N hafta/ay, yıllık; bitiş ve tekrar sayısı; 31'i olmayan ayda son güne kaydırma ya da atlama; hafta sonundan önceki/sonraki iş gününe kaydırma; tek seferlik atlama, tutar ve tarih değişikliği. |
| `forecast`   | Bugünkü bakiye, kurallar ve değişken harcama bütçesinden günlük bakiye serisi, ilk eksi gün, en düşük nokta, ay özeti, harcanabilir tutar.                                                                                                                             |

## Dosya katmanı (`src/storage/`, `src-tauri/src/storage.rs`)

Veri biçimi: [docs/veri-formati.md](docs/veri-formati.md). Klasörde Markdown (frontmatter), YAML ve
CSV; Türkçe ya da İngilizce alan adları. Hatalı dosya satırıyla bildirilir ve üstüne yazılmaz,
bilinmeyen alanlar ve yorumlar korunur, dışarıda değişen dosya otomatik yeniden yüklenir.
Diske yalnız Rust erişir: yollar seçilen klasörle sınırlı, yazma geçici dosya + yerine koyma.

Her tekrarın iki tarihi vardır: **nominal** (kuralın takvimindeki gün, tekrarın kimliği) ve
**date** (paranın gerçekten hareket ettiği gün, hafta sonu kaydırması ya da elle taşıma sonrası).
Ödenen işlem kurala `kalem + nominal` ile bağlanır; kural sonradan değişse de geçmiş bozulmaz.

## Yedek, aktarma ve gizlilik (`src/io/`, `src-tauri/src/transfer.rs`)

- **Tam yedek:** veri klasörünün `.zip` kopyası. İstenirse parolayla şifreli `.scrye` dosyası
  (PBKDF2-SHA256 600.000 tur + AES-256-GCM, tarayıcının kendi WebCrypto'su). Parola unutulursa
  yedek açılamaz.
- **Dışa aktarma:** tek JSON (tutarlar metin, ondalıklı sayı yok) ve Excel için CSV (`;`, virgüllü
  tutar, GG.AA.YYYY).
- **Geri yükleme:** önce önizleme (yeni, aynı, çakışan dosyalar); sonra yeni boş bir klasöre açma ya
  da bu klasörle birleştirme (işlemler id ile birleşir, çakışan diğer dosyalarda mevcut olan kalır).
- **Banka ekstresi CSV'si:** sütunlar eşlenir, aynı işlem iki kez eklenmez.
- **Gizlilik modu:** göz düğmesi ya da `Ctrl H`; tutarlar `•••• ₺` olur.
- **Sıfır dış istek:** CSP yalnız uygulamanın kendisine izin verir, fontlar pakette, telemetri yok.
  `src/privacy.test.ts` bunu kaynakta ve derlenmiş pakette denetler.

## Lisans

MIT
