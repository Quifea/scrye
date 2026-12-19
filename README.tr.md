<div align="center">

<img src="docs/img/logo.png" width="96" alt="Scrye simgesi: ufukta güneş ve yansıması" />

# Scrye

**Nakit akışını olmadan önce gör.**<br />
Yerel öncelikli bir masaüstü bütçe uygulaması. Paranın kaydı kendi bilgisayarında, okunur
dosyalarda durur.

[İndir](https://github.com/Quifea/scrye/releases/latest) ·
[Web demosu](https://quifea.github.io/scrye/) ·
[English](README.md)

[![Sürüm](https://img.shields.io/github/v/release/Quifea/scrye?include_prereleases&label=s%C3%BCr%C3%BCm)](https://github.com/Quifea/scrye/releases)
[![CI](https://github.com/Quifea/scrye/actions/workflows/ci.yml/badge.svg)](https://github.com/Quifea/scrye/actions/workflows/ci.yml)
[![Lisans: MIT](https://img.shields.io/badge/lisans-MIT-blue.svg)](LICENSE)

<img src="docs/img/defter.png" alt="Scrye defteri: şu anki bakiye, ayın geliri ve gideri, yaklaşan ödemeler, hızlı giriş ve ay özeti" />

</div>

Bütçe uygulamalarının çoğu geriye bakar: geçen ay para nereye gitti? Scrye ileriye bakar. Kira
5'inde, maaş 1'inde, kart ekstresi 21'inde. Ayın 28'inde hesapta para kalıyor mu? Scrye her
günün bakiyesini hesaplar ve eksiye düşeceğin ilk günü haftalar öncesinden gösterir.

İsim _scrying_'den gelir: aynaya bakıp geleceği görmek.

## Özellikler

- **Günlük bakiye tahmini.** Düzenli gelir ve giderler, kart ekstreleri ve aylık harcama bütçesi
  önümüzdeki 12 ayın gün gün bakiyesine dönüşür. En düşük nokta ve ilk eksi gün önceden görünür.
- **Takvim.** Her günün kalemleri ve gün sonu bakiyesiyle ay takvimi, 30/60/90 günlük bakiye
  çizgisi ve istediğin aralık için ek takvimler, örneğin maaş dönemi (ayın 15'inden sonraki ayın
  14'üne).
- **Önümüzdeki 12 ay.** Bu ay ve sonraki on bir ay için gelir, gider, net ve ay sonu bakiyesi;
  takvim ayına ya da maaş dönemine göre.
- **Defter.** Pencere açmadan harcama yazma, tek tıkla hızlı şablonlar, kategori sınırları, ay
  sonunda fazla harcama uyarısı ve silince geri al.
- **Kredi kartı ve taksit.** Kartla yapılan harcama, yapıldığı gün değil ekstrenin son ödeme
  gününde bakiyeden çıkar. Taksitli alımlar sonraki ekstrelere bölünür.
- **"Bunu alırsam?"** Bir alımı ya da taksit planını dene, hiçbir şey kaydetmeden etkisini bakiye
  çizgisinde ikinci bir çizgi olarak gör.
- **Banka ekstresi içe aktarma.** CSV dökümlerini okur (Türkçe tutar biçimi, Borç/Alacak
  sütunları dahil), aynı işlemi iki kez eklemez, kategoriyi senin kurallarından ve geçmiş
  işlemlerden önerir.
- **Bakiye eşitleme ve tampon.** Bankadaki gerçek bakiyeyi yazıp farkı düzelt. "Bunun altına
  inme" tutarı belirle, inmeden önce uyarı al.
- **Yedek ve dışa aktarma.** Klasörün `.zip` kopyası ya da parolayla şifreli `.scrye` dosyası
  (AES-256-GCM, 600.000 turlu PBKDF2-SHA256). Her geri yükleme önce önizlenir. JSON, Excel uyumlu
  CSV ve `.ics` takvim hatırlatmaları olarak dışa aktarılır.
- **Beş tema, iki dil.** Monokrom gece (varsayılan), Monokrom gün, Limon gece, Derin deniz ve
  Alacakaranlık. Türkçe ya da İngilizce arayüz. Gizlilik modu (`Ctrl H`) ekran paylaşırken bütün
  tutarları gizler, `Ctrl K` komut menüsünü açar.

<img src="docs/img/temalar.png" alt="Aynı ekran beş temada: Monokrom gece, Monokrom gün, Limon gece, Derin deniz ve Alacakaranlık" />

| Takvim                                                                                              | Önümüzdeki 12 ay                                                                         |
| --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| ![Gün sonu bakiyeli ay takvimi, yaklaşan ödemeler ve 90 günlük bakiye çizgisi](docs/img/takvim.png) | ![Önümüzdeki 12 ayın tablosu: gelir, gider, net ve ay sonu bakiyesi](docs/img/12-ay.png) |

## Verin senin, dosyaların senin

Hesap yok, sunucu yok, telemetri yok. Scrye her şeyi senin seçtiğin bir klasörde, herhangi bir
editörle açılabilen dosyalarda tutar:

```
Scrye/
  scrye.yaml                  ayarlar, bütçeler, kategoriler
  hesaplar.yaml               nakit, banka ve kart hesapları
  kurallar/kira.md            her düzenli kalem bir Markdown notu
  islemler/2026/2026-12.csv   gerçekleşen işlemler, ay başına bir CSV
```

Klasörü Obsidian, Notepad ya da Excel ile açabilir, bir eşitleme klasörüne koyabilir ya da git ile
sürümleyebilirsin. Scrye yarın ortadan kalksa da verin okunur kalır. Alan adları Türkçe ya da
İngilizce yazılabilir (`tutar` ya da `amount`).

**Bilgisayarından ne çıkar?** İsteğe bağlı yapay zekâ simgelerini açmadıkça hiçbir şey. Kendi
Google Gemini API anahtarını eklersen, kategori simgesi için yazdığın kısa tarif (ör. "pizza")
çizilmesi için Google'a gönderilir. Tutarlar, notlar ve dosyalar asla gönderilmez; anahtar
işletim sisteminin kimlik deposunda saklanır. Uygulamanın arayüzü hiçbir ağ bağlantısı açamaz;
bir test bunu hem kaynak kodda hem derlenmiş pakette denetler.

Dosyalar diskte şifreli değildir: kullanıcı klasörünü açabilen biri, diğer belgelerin gibi
bunları da okuyabilir. Veriyi başka bir yere taşırken şifreli `.scrye` yedeğini kullan.

## Kurulum

Son sürümü [Releases](https://github.com/Quifea/scrye/releases/latest) sayfasından indir.

| Sistem  | Dosya                                         | Not                                                                     |
| ------- | --------------------------------------------- | ----------------------------------------------------------------------- |
| Windows | `Scrye_<sürüm>_x64-setup.exe` (ya da `.msi`)  | Windows 10 ve 11                                                        |
| Linux   | `Scrye_<sürüm>_amd64.AppImage` (ya da `.deb`) | `chmod +x Scrye_*.AppImage`, sonra çalıştır                             |
| macOS   | `Scrye_<sürüm>_universal.dmg`                 | **Deneysel:** Apple Silicon ve Intel, gerçek bir Mac'te henüz denenmedi |

**Kurulum dosyaları henüz kod imzalı değil**, bu yüzden ilk açılışta sistem uyarı verir:

- **Windows:** SmartScreen "Windows bilgisayarınızı korudu" der. **Ek bilgi → Yine de çalıştır**.
- **macOS:** uygulama ad-hoc imzalı ama Apple onaylı (notarized) değil. Bir kez açmayı dene,
  sonra **Sistem Ayarları → Gizlilik ve Güvenlik**'te **Yine de Aç**'a tıkla.
- **Linux:** bazı dağıtımlarda AppImage için FUSE gerekir; bkz.
  [AppImage rehberi](https://docs.appimage.org/user-guide/troubleshooting/fuse.html).

Her sürümde `SHA256SUMS.txt` bulunur. İndirdiğin dosyayı onunla karşılaştır ve yalnız bu deponun
Releases sayfasından indir.

İlk açılışta **Belgeler/Scrye klasörünü kullan**'ı seç ya da başka bir klasör göster; ardından
hitap ve şu anki toplam bakiye sorulur.

## Kaynaktan derleme

Node.js 22+, Rust (stable) ve sistemine uygun
[Tauri önkoşulları](https://v2.tauri.app/start/prerequisites/) gerekir.

```sh
npm install
npm run tauri dev       # masaüstü penceresini açar (ilk derleme birkaç dakika sürer)
npm run check           # tip, lint, biçim ve testler, CI ile aynı
npm run tauri build     # kurulum dosyaları src-tauri/target/release/bundle/ altında
```

Denemek için uygulamaya `examples/ornek-veri` klasörünün bir **kopyasını** göster: uygulama
açtığı klasöre yazar. `npm run dev`, arayüzü bellekteki örnek veriyle tarayıcıda
(`http://localhost:1420`) çalıştırır.

Nasıl yapıldığı (katmanlar, tekrar motoru, neden hiç ondalıklı sayı yok, güvenli dosya yazma):
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (İngilizce). Dosya biçimi:
[docs/veri-formati.md](docs/veri-formati.md).

## Durum

Scrye 0.1 sürümünde; yazarının kendi günlük bütçesi için yapıldı. Yaklaşık 950 birim testi ve
uçtan uca bir duman testi var, yine de pürüzler olabilir; yedek almayı ihmal etme. Sonraya
kalanlar: masaüstü ödeme hatırlatmaları, Android sürümü ve enflasyona göre reel görünüm.

## Katkı ve güvenlik

Issue ve pull request'ler açık; bkz. [CONTRIBUTING.md](CONTRIBUTING.md). Güvenlik sorunlarını
[SECURITY.md](SECURITY.md)'de anlatıldığı gibi gizli olarak bildir.

Scrye, insan yönetiminde yapay zekâ kodlama ajanlarının (Claude ve Codex) yardımıyla yapıldı. Her
değişiklik commit'lenmeden önce incelendi ve test edildi.

## Lisans

[MIT](LICENSE)
