# Optimizasyon taraması (2026-12-13)

Kapsam: paket boyutu, kod bölme, gömülü yazı tipleri. Ölçümler Vite 8.4.2 (Rolldown) ile
`npm run build` (masaüstü, `dist/`) ve `npm run build:demo` (web demosu, `dist-demo/`) çıktısından.
Masaüstünde dosyalar yerel diskten okunur; kazanç ağda değil, açılışta ayrıştırılan/derlenen
JS miktarında ve bellekte. Web demosunda kazanç ilk indirmede.

## Ölçüm: önce

Tek JS parçası; Vite 500 kB uyarısı veriyordu.

| Derleme  | Dosya     |      Ham |     gzip |
| -------- | --------- | -------: | -------: |
| masaüstü | index.js  | 811,8 kB | 261,8 kB |
| demo     | index.js  | 812,5 kB | 262,0 kB |
| ikisi    | index.css |  84,4 kB |  14,0 kB |

`dist/` toplam 2,06 MB; bunun ~1,3 MB'ı 84 yazı tipi dosyası (14 alt küme × 6 ağırlık, hem woff2
hem woff). Uygulama yalnız latin ve latin-ext karakterleri kullanıyor.

Paket içeriği (source-map-explorer, minify sonrası, yaklaşık):

| Modül                                               |  kB |
| --------------------------------------------------- | --: |
| react-dom                                           | 202 |
| src/ui (uygulama arayüzü)                           | 114 |
| @base-ui/react + utils                              | 113 |
| yaml                                                |  94 |
| sonner                                              |  33 |
| src/storage                                         |  33 |
| tailwind-merge                                      |  29 |
| src/components                                      |  18 |
| src/io (yedek, banka CSV)                           |  17 |
| @number-flow                                        |  15 |
| src/core                                            |  14 |
| fflate                                              |  12 |
| cmdk + @radix-ui dialog/odak/kaydırma + floating-ui | ~45 |

Not: recharts yok (grafikler el yazımı SVG). En büyük üç kalem react-dom, base-ui ve yaml;
üçü de açılışta gerekiyor (veri YAML dosyalarından okunuyor), bölünemez.

## Yapılanlar

1. **Kod bölme** (`src/ui/lazyViews.tsx`, yeni). Açılış ekranı Almanak ana parçada kaldı;
   şunlar `React.lazy` + `Suspense` ile ayrı parçalara alındı:
   - Defter (`LedgerView` + `ledger.ts`), Düzenli (`Recurring`), İşlemler ve Hesaplar (`Views`),
   - Yedek ve aktarma (`Transfer` + `src/io` + fflate + Web Crypto kodu),
   - Komut menüsü (cmdk ve Radix bağımlılıkları) ve kalem penceresi (`ItemDialog`): pencere bir
     kez açılana dek hiç çizilmez, modül de yüklenmez; açıldıktan sonra kapanış animasyonu için
     çizili kalır.

   Shell yalnız içe aktarma satırlarında değişti; bileşen adları aynı, JSX'e dokunulmadı.
   Yer tutucu: metinsiz, `aria-busy`, `min-h-[60vh]` boş alan; başlık ve gezinti yerinden
   oynamıyor. Transfer bölümü sayfanın altında olduğu için yer tutucusu boş (`null`).

   Ön yükleme: yalnız web demosunda (`IS_DEMO`) tarayıcı boşta kalınca (`requestIdleCallback`,
   yoksa 1,5 sn sonra) bütün parçalar çekilir, sayfa geçişinde ağ beklemesi olmaz. Masaüstünde
   parçalar ilk kullanımda diskten yüklenir; hiç açılmayan sayfa (çoğu oturumda yedek) belleğe
   hiç girmez.

2. **Yazı tipleri** (`src/fonts.css`, yeni; `src/index.css` artık onu içe aktarıyor). Kullanılan
   altı ağırlık aynı kaldı (Alegreya 500/700/500 italik, Alegreya Sans 400/500/700); yalnız
   latin + latin-ext alt kümeleri, yalnız woff2. `@font-face` blokları Fontsource CSS'inden
   birebir alındı, `unicode-range` korunduğu için tarayıcı yine yalnız gereken dosyayı indirir.
   Kiril/Yunan/Vietnam karakterleri sistem yazı tipine düşer. Fontsource sürümü değişirse
   dosyayı paketteki `<ağırlık>.css` ile karşılaştırmak gerekir.

3. `manualChunks` kullanılmadı: Vite 8'de nesne biçimi kaldırıldı, fonksiyon biçimi eskidi
   (yerine `build.rolldownOptions.output.codeSplitting`). Dinamik içe aktarmalar yeterli bölmeyi
   verdi; elle gruplama gerekmedi.

## Ölçüm: sonra

| Parça                     | Masaüstü ham |     gzip | Demo ham |     gzip |
| ------------------------- | -----------: | -------: | -------: | -------: |
| index.js (açılış)         |     662,5 kB | 213,4 kB | 663,4 kB | 213,8 kB |
| command.js (komut menüsü) |      57,8 kB |  19,3 kB |  57,8 kB |  19,3 kB |
| Transfer.js               |      43,4 kB |  17,6 kB |  43,4 kB |  17,6 kB |
| LedgerView.js             |      17,7 kB |   5,7 kB |  17,7 kB |   5,7 kB |
| Views.js                  |      12,5 kB |   4,2 kB |  12,5 kB |   4,2 kB |
| ItemDialog.js             |      10,5 kB |   3,9 kB |  10,5 kB |   3,9 kB |
| ledger.js                 |       7,2 kB |   3,0 kB |   7,2 kB |   3,0 kB |
| Recurring.js              |       7,1 kB |   2,5 kB |   7,1 kB |   2,5 kB |
| textarea.js (ortak)       |       0,7 kB |   0,4 kB |   0,7 kB |   0,4 kB |
| index.css                 |      74,2 kB |  12,8 kB |  74,3 kB |  12,8 kB |

Özet:

- Açılış JS'i: 811,8 → 662,5 kB ham (−18 %), 261,8 → 213,4 kB gzip (−18 %).
- CSS: 84,4 → 74,2 kB (yazı tipi tanımları azaldı).
- Yazı tipi dosyası: 84 → 12; `dist/` toplamı 2,06 MB → 1,17 MB (−43 %). Tauri kurulum paketine
  giren ön yüz varlıkları da bu kadar küçülür.
- Ana parça hâlâ 500 kB uyarı sınırının üstünde; tabanı react-dom + base-ui + yaml (~410 kB)
  oluşturuyor.

## Doğrulama

- `npm run check` (typecheck, lint, prettier, 510 test) geçti; `npm run build` ve
  `npm run build:demo` geçti.
- Demo derlemesi `vite preview --mode demo` ile açılıp Playwright (headless Edge) ile gezildi:
  ilk yüklemede yalnız `index.js` iniyor; boşta kalınca diğer 8 parça çekiliyor; Defter,
  Düzenli, İşlemler, Hesaplar (Yedek ve aktarma bölümü dahil), Almanak açıldı; Ctrl K → "Abonelik
  ekle" kalem penceresini açtı; "Harcama ekle" penceresi açıldı. Konsol hatası, sayfa hatası,
  başarısız istek yok.
- İsteğe bağlı yükleme yolu ayrıca denendi: `requestIdleCallback` kapatılıp parçalar 800 ms
  geciktirildi; Defter'e tıklanınca yer tutucu göründü, gezinti çubuğu yerinden oynamadı, sayfa
  geldiğinde yer tutucu kalktı, hata yok.
- Tauri duman testi (`npm run smoke`) bu dalda koşulmadı (port 1420 paralel işle çakışıyor);
  birleştirme sonrası koşulacak.

## Önerilen, yapılmayanlar

- **Çalışma anı:** tahmin motoru zaten `Shell`'de `useMemo` ile `[data, today]`'e bağlı; Almanak
  senaryosu, ufuk grafiği ve özetler de memo'lu. Ölçülmüş bir gereksiz yeniden hesaplama
  bulunmadı, değişiklik yapılmadı. Küçük not: `Shell`'deki tahmin `useMemo`'su hata durumunda
  `toast.error` çağırıyor (render sırasında yan etki); geliştirme modunda StrictMode yüzünden iki kez bildirim çıkabilir.
  Hata durumu `useEffect`'e taşınabilir.
- **yaml (94 kB):** açılışta gerekli. Yalnız okuma için daha küçük bir ayrıştırıcıya geçmek ya
  da yazma tarafını (`stringify`, belge düzenleme) ayrı parçaya almak araştırılabilir; veri
  biçimi sözleşmesini etkilediği için ayrı iş.
- **Uyarı sınırı:** ana parça tabanı ~410 kB bağımlılık; `build.chunkSizeWarningLimit` 700'e
  çekilirse uyarı gürültüsü kalkar. Bilerek açık bırakıldı, büyümeyi görünür tutuyor.
- **Satıcı parçası:** web demosu için react-dom/base-ui/yaml'ı `codeSplitting` grubuyla ayrı
  parçaya almak, uygulama kodu değişince tarayıcı önbelleğinin satıcı kısmını korumasını sağlar.
  Masaüstünde faydası yok; demo sık güncellenirse değerlendirilir.
- **textarea.js (0,7 kB):** ItemDialog ile Transfer'in ortak küçük parçası; ayrı istek maliyeti
  önemsiz. İstenirse Rolldown `codeSplitting` `minSize` ile birleştirilebilir.
- **Gezinti üzerine ön yükleme:** masaüstünde de ilk tıklama gecikmesini sıfırlamak için menü
  düğmesinde `onPointerEnter` ile ilgili parça çekilebilir; şimdilik gerek görülmedi.
