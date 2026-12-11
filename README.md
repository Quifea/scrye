# Scrye

Yerel dosyalarla çalışan, hesap ve şifre istemeyen bir nakit akışı tahmin uygulaması.
Tekrarlı gelir ve giderlerden günlük bakiyeyi hesaplar ve eksiye düşeceğin günü önceden gösterir.

İsim _scrying_'den gelir: aynaya bakıp geleceği görmek.

> Durum: **Faz 1, çekirdek motor.** Arayüz henüz yok; açılan pencere örnek veriyle motorun
> önizlemesidir. Yol haritası için proje notlarına bakın.

## Gereksinimler

- Node.js 22+
- Rust (stable) ve [Tauri önkoşulları](https://tauri.app/start/prerequisites/) (Windows'ta WebView2 ve MSVC Build Tools)

## Çalıştırma

```sh
npm install          # ilk seferde
npm run tauri dev    # masaüstü penceresini açar (ilk derleme birkaç dakika sürer)
```

**Kapatma:** pencereyi X ile kapatın; uygulama tepsiye gizlenmez, tamamen kapanır.
Terminalde çalışıyorsa `Ctrl+C` da kapatır.

## Test ve kontrol

```sh
npm test             # birim testleri (Vitest)
npm run coverage     # kapsam raporu
npm run check        # tip + lint + biçim + test, CI ile aynı
```

## Çekirdek motor (`src/core/`)

Saf TypeScript; React, Tauri ya da `Date` ayrıştırmasına bağlı değil.

| Modül        | Ne yapar                                                                                                                                                                                                                                                               |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `money`      | Para tam sayı kuruş. `"12500.00"` metnini float kullanmadan okur, `tr-TR` biçimler, taksite böler (kalan son taksite).                                                                                                                                                 |
| `date`       | `YYYY-MM-DD` takvim günleri; gün numarası aritmetiğiyle ay sonu, hafta günü, gün/ay ekleme. Saat dilimi tuzağı yok.                                                                                                                                                    |
| `recurrence` | Tekrar motoru: ayın günleri (1, 5, 6, son gün), haftanın günleri, her N hafta/ay, yıllık; bitiş ve tekrar sayısı; 31'i olmayan ayda son güne kaydırma ya da atlama; hafta sonundan önceki/sonraki iş gününe kaydırma; tek seferlik atlama, tutar ve tarih değişikliği. |
| `forecast`   | Bugünkü bakiye, kurallar ve değişken harcama bütçesinden günlük bakiye serisi, ilk eksi gün, en düşük nokta, ay özeti, harcanabilir tutar.                                                                                                                             |

Her tekrarın iki tarihi vardır: **nominal** (kuralın takvimindeki gün, tekrarın kimliği) ve
**date** (paranın gerçekten hareket ettiği gün, hafta sonu kaydırması ya da elle taşıma sonrası).
Ödenen işlem kurala `kalem + nominal` ile bağlanır; kural sonradan değişse de geçmiş bozulmaz.

## Lisans

MIT
