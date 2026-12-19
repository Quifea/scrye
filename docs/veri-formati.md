# Scrye veri biçimi (şema 1)

[English](data-format.md)

Scrye'nin tüm verisi, kullanıcının seçtiği bir klasörde, elle okunup düzenlenebilen düz metin
dosyalarında durur. Uygulama açıkken bu dosyaları başka bir programla (Obsidian, Notepad, VS Code)
düzenleyebilirsiniz; Scrye değişikliği görür ve yeniden yükler.

```
Scrye/
  scrye.yaml                    ← şema sürümü, dil, nick, para birimi, bütçeler
  hesaplar.yaml                 ← nakit, banka, kart
  kurallar/kira.md              ← her tekrarlı ya da tek seferlik kalem bir not
  islemler/2026/2026-12.csv     ← gerçekleşen işlemler, ay başına bir dosya
  .scrye/yedek/                 ← şema göçünden önce alınan yedekler
```

## Genel kurallar

- **Kodlama:** UTF-8. Satır sonu LF yazılır, okurken CRLF de kabul edilir.
- **Dosya adları:** küçük harf, rakam, `-` ve `_`; Türkçe harf ve boşluk yok (`kira.md`, `telefon-taksit.md`).
  Linux'ta büyük/küçük harf farklıdır.
- **Tutar:** metin olarak, nokta ondalık ayırıcı, en çok iki ondalık: `"15000.00"`, `"450"`, `"842.35"`.
  Uygulama hep bu biçimde yazar. Elle düzenlerken Türkçe yazım da okunur: `"15.000,00"`,
  `"15000,00"`, `"15.000"`. Virgül varsa ondalıktır, noktalar binliktir. Virgül yoksa ve noktadan
  sonra tam üç hane geliyorsa nokta binliktir (`1.500` = bin beş yüz); `1.50` ve `1.5` ondalıktır.
  Karışık yazım (`1,500.00`, `1.5000`) hatadır. CSV'de virgüllü tutarı tırnak içine alın.
  YAML'da tırnak önerilir ama zorunlu değil; uygulama değeri asla ondalıklı sayıya (float)
  çevirmez, kuruş olarak tam sayıyla tutar.
- **Tarih:** `YYYY-AA-GG` (`2026-01-05`).
- **Değerler:** büyük/küçük harf ve Türkçe harf farkı gözetilmez: `Aylık`, `aylik`, `AYLIK` aynıdır.
- **Bilinmeyen alanlar** silinmez: uygulama onları kullanmaz, kaydederken olduğu gibi korur ve bir
  uyarı gösterir. Yorumlar (`# ...`) ve alan sırası da korunur.
- **Hatalı dosya** (ör. `kurallar/kira.md, 4. satır: geçersiz tutar`) kullanılmaz ve üstüne yazılmaz;
  diğer dosyalar çalışmaya devam eder. Düzeltip kaydedince otomatik yeniden yüklenir.

## Dil

Dosya ve alan adları iki dilde yazılabilir. Klasörün dili `scrye.yaml` içindeki `dil` (`language`)
alanıdır; varsayılan `tr`. Okurken iki dildeki anahtarlar da tanınır, uygulama yazarken klasörün
dilini kullanır (var olan bir alanı yazıldığı dilde bırakır). Aynı alanı iki dilde birden yazmak
hatadır (`ad` ve `name`).

| Kanonik                           | tr                             | en                                    |
| --------------------------------- | ------------------------------ | ------------------------------------- |
| hesap dosyası                     | `hesaplar.yaml`                | `accounts.yaml`                       |
| kalem klasörü                     | `kurallar/`                    | `rules/`                              |
| işlem klasörü                     | `islemler/`                    | `transactions/`                       |
| kategori bütçeleri (`scrye.yaml`) | `butceler`                     | `budgets`                             |
| kalem grubu (`kurallar/<id>.md`)  | `grup`                         | `group`                               |
| kategori simgeleri (`scrye.yaml`) | `kategori_simgeleri`           | `category_icons`                      |
| simge, renk (kalem ve kategori)   | `simge`, `renk`                | `icon`, `color`                       |
| grup değerleri                    | `abonelik`, `fatura`, `taksit` | `subscription`, `bill`, `installment` |

## scrye.yaml

```yaml
surum: 1 # şema sürümü (version)
dil: tr # tr | en (language)
nick: Ada
para_birimi: TRY # ISO 4217 (currency)
degisken_butce: "6000.00" # aylık planlanmamış harcama (variable_budget), isteğe bağlı
kategoriler: [Maaş, Ev, Market, Sağlık] # categories, isteğe bağlı
butceler: # budgets, isteğe bağlı: kategori başına aylık harcama sınırı
  Market: "4000.00"
  Dışarıda yemek: "1500.00" # kategori adı olduğu gibi; Türkçe harf ve boşluk olabilir
kategori_simgeleri: # category_icons, isteğe bağlı: kategori başına simge ve renk
  Market: { simge: 🛒, renk: yesil }
  Ev: { simge: ev } # hazır simge adı; renk yazılmazsa otomatik
hizli_sablonlar: # quick_templates, isteğe bağlı: Defter > Hızlı giriş'te tek tıkla yazılan harcamalar
  - { ad: Kahve, tutar: "90.00", kategori: Yeme-içme, odeme: kart }
  - { ad: Simit, tutar: "15.00" } # kategori ve ödeme yolu yazılmazsa boş kalır
```

`kategoriler` yoksa uygulama hazır bir liste önerir; listede olmayan ama bir kalemde ya da işlemde
kullanılan kategori de seçeneklerde görünür. Aynı ad (büyük/küçük harf farkı dahil) iki kez
yazılmışsa ikincisi uyarıyla atlanır. Listeye ilk ekleme ya da çıkarma Hesaplar ekranından yapılınca
alan dosyaya yazılır.

`butceler` her satırda bir kategori adı ve o kategorinin aylık sınırını taşır; tutar kuralları
`degisken_butce` ile aynıdır (metin, sıfırdan büyük). Kategorinin `kategoriler` listesinde olması
gerekmez. Geçersiz tutar satırıyla hata verir; aynı kategori (büyük/küçük harf farkı dahil) iki kez
yazılmışsa ikincisi uyarıyla atlanır. Hiç sınır yoksa alan yazılmaz. Alan isteğe bağlıdır, şema
sürümünü değiştirmez: onsuz dosyalar aynen okunur.

`kategori_simgeleri` her satırda bir kategori adı ve `{simge, renk}` taşır; ikisi de isteğe
bağlıdır. **Simge** ya tek bir emoji (`🛒`) ya da hazır simge adlarından biridir: `market`, `ev`,
`kira`, `fatura`, `elektrik`, `su`, `dogalgaz`, `internet`, `telefon`, `ulasim`, `araba`, `yakit`,
`seyahat`, `maas`, `gelir`, `birikim`, `yatirim`, `banka`, `kart`, `nakit`, `cuzdan`, `kredi`,
`vergi`, `abonelik`, `yemek`, `kahve`, `saglik`, `eczane`, `spor`, `egitim`, `kitap`, `eglence`,
`muzik`, `oyun`, `giyim`, `hediye`, `bagis`, `evcil`, `cocuk`, `tamir`, `diger` (İngilizce:
`groceries`, `home`, `rent`, `bill`, `power`, `water`, `gas`, `internet`, `phone`, `transport`,
`car`, `fuel`, `travel`, `salary`, `income`, `savings`, `investment`, `bank`, `card`, `cash`,
`wallet`, `loan`, `tax`, `subscription`, `food`, `coffee`, `health`, `pharmacy`, `sport`,
`education`, `book`, `entertainment`, `music`, `game`, `clothing`, `gift`, `donation`, `pet`,
`child`, `repair`, `other`). **Renk** temanın grafik paletinden bir addır: `mavi`, `turuncu`,
`turkuaz`, `sari`, `pembe`, `yesil`, `mor`, `kirmizi`, `gri` (`blue`, `orange`, `teal`, `amber`,
`pink`, `green`, `purple`, `red`, `gray`); serbest renk kodu yoktur, tüm temalarda okunur kalsın
diye. Seçilmeyen simge kategorinin adından tahmin edilir, seçilmeyen renk listedeki sırasından
gelir. Yalnız görünüş olduğundan tanınmayan değer hata değil uyarıdır: otomatik simgeye düşülür
ve satır dosyada korunur. Hiç seçim yoksa alan yazılmaz; alan şema sürümünü değiştirmez.

`hizli_sablonlar` her elemanda bir şablon taşır (`name`, `amount`, `category`, `payment`):
`ad` işlemin notu olur, `tutar` sıfırdan büyük bir tutardır, `kategori` ve `odeme` isteğe
bağlıdır. `odeme` hesap adı değil ödeme yoludur: `nakit`, `kart` (banka kartı), `kredi` (kredi
kartı) (`cash`, `debit`, `credit`); şablon kullanılınca o türün hesap listesindeki ilk hesabına
yazılır. Okunamayan şablon uyarıyla atlanır, diğerleri çalışır. Liste boşalınca alan yazılmaz;
alan şema sürümünü değiştirmez.

Sürüm, uygulamanın bildiğinden büyükse klasör **salt okunur** açılır (daha yeni bir Scrye ile
yazılmış). Küçükse klasör güncellenmeden yazılmaz, önce göç yapılır (açılışta "Klasörü güncelle" düğmesi); göç değişen her dosyanın eski hâlini
`.scrye/yedek/surum-<eski>/` altına kopyalar.

## hesaplar.yaml

```yaml
hesaplar: # accounts
  - id: banka # küçük harf, rakam, - _ ; kalemler ve işlemler buna bağlanır
    ad: Maaş hesabı # name
    tur: banka # nakit | banka | kart  (type: cash | bank | card)
    acilis_bakiyesi: "4250.00" # opening_balance, isteğe bağlı, eksi olabilir
    acilis_tarihi: 2026-12-01 # opening_date
  - id: kart
    ad: Kredi kartı
    tur: kart
    kesim_gunu: 10 # statement_day (1-31)
    son_odeme_gunu: 20 # due_day (1-31)
```

**Kart:** kesim ve son ödeme günü yazılmış kartta harcama, bakiyeden yapıldığı gün değil, düştüğü
ekstrenin son ödeme gününde çıkar. Kesim gününe kadar (dahil) yapılan harcama o ayın ekstresine,
sonrası ertesi ayınkine girer; 31 gibi olmayan günler ayın son gününe iner. Son ödeme, kesimden
sonraki ilk `son_odeme_gunu`dür; hafta sonuna düşerse pazartesiye kayar. Ekstrenin son ödeme
gününde tamamen ödendiği varsayılır. Karta bağlı kalemler (abonelik) kendiliğinden çekilmiş sayılır,
"ödendi" işareti istemez. Kartın `acilis_bakiyesi` borçtur (eksi yazılır). Günleri eksik kart
sıradan hesap gibi davranır.

## kurallar/<id>.md

Dosya adı (uzantısız) kalemin kimliğidir. `---` satırları arasında alanlar, altında serbest not.

```markdown
---
ad: Kira # name (zorunlu)
tur: gider # gelir | gider (kind, zorunlu)
tutar: "15000.00" # amount, sıfırdan büyük (zorunlu)
hesap: banka # account, isteğe bağlı
kategori: Ev # category, isteğe bağlı
tekrar: aylik # tek | haftalik | aylik | yillik (repeat, zorunlu)
baslangic: 2026-01-05 # start (zorunlu); tek seferlikte o günün kendisi
gunler: [5, son] # days; aylıkta 1-31 ya da son, haftalıkta pzt sal car per cum cmt paz
her: 1 # every: her N hafta/ay/yıl (varsayılan 1)
bitis: 2027-12-31 # end, isteğe bağlı (dahil)
adet: 12 # count: en çok bu kadar tekrar, atlananlar da sayılır
hafta_sonu: sonra # yok | once | sonra (weekend): cumartesi/pazar ödemesini cumaya ya da pazartesiye kaydır
olmayan_gun: son_gun # son_gun | atla (missing_day): 31'i olmayan ayda son güne kaydır ya da o ayı atla
grup: fatura # abonelik | fatura | taksit (group: subscription | bill | installment), isteğe bağlı
simge: 🏠 # icon, isteğe bağlı: tek emoji ya da hazır simge adı (bkz. scrye.yaml)
renk: mavi # color, isteğe bağlı: grafik paletinden ad
istisnalar: # exceptions: tek bir tekrarı değiştir
  - tarih: 2026-03-05 # date: tekrarın kendi takvimindeki tarihi
    atla: evet # skip
  - tarih: 2027-01-05
    tutar: "16500.00" # amount: yalnız bu tekrar için
    tasi: 2027-01-07 # move_to: yalnız bu tekrarı başka güne taşı
---

Serbest not; uygulama dokunmaz.
```

`gunler` yazılmazsa gün `baslangic`tan gelir. Haftalık günler sayıyla da yazılabilir (1 = pazartesi).

`grup` kalemin listede hangi grupta görüneceğini söyler; yazılmazsa uygulama grubu kalemin
kendisinden çıkarır. Tanınmayan değer satırıyla hatadır. Alan isteğe bağlıdır, şema sürümünü
değiştirmez.

`simge` ve `renk` kalemin kendi görünüşüdür ve kategorinin seçimini (`kategori_simgeleri`) ezer;
ikisi ayrı ayrı düşer (yalnız renk seçilmişse simge kategoriden gelir), hiçbiri yoksa kalem
grubunun simgesi kullanılır. Tek seferlik işlem (`islemler/`) simge tutmaz: kalemine, yoksa
kategorisine bakar. Değerler `kategori_simgeleri` ile aynıdır; tanınmayan değer uyarıdır.

## islemler/YYYY/YYYY-AA.csv

Gerçekleşen işlemler. İlk satır başlıktır; sütun sırası serbesttir, bilinmeyen sütunlar korunur.

```csv
id,tarih,tur,tutar,hesap,kategori,kalem,planlanan,aciklama,taksit
t-kira-1205,2026-12-05,gider,15000.00,banka,Ev,kira,2026-12-05,,
t-market-1206,2026-12-06,gider,842.35,kart,Market,,,"Haftalık market, ""indirimli""",
t-telefon-1212,2026-12-12,gider,24000.00,kart,Elektronik,,,Telefon,12
```

| Sütun       | en             | Zorunlu | Açıklama                                                             |
| ----------- | -------------- | ------- | -------------------------------------------------------------------- |
| `id`        | `id`           | evet    | dosyada tekil; küçük harf, rakam, `-`, `_`                           |
| `tarih`     | `date`         | evet    | dosyanın ayında olmalı                                               |
| `tur`       | `kind`         | evet    | `gelir` / `gider`                                                    |
| `tutar`     | `amount`       | evet    | sıfırdan büyük                                                       |
| `hesap`     | `account`      |         | hesap id'si                                                          |
| `kategori`  | `category`     |         |                                                                      |
| `kalem`     | `item`         |         | planlanmış bir kalemin ödemesiyse kalemin id'si                      |
| `planlanan` | `planned`      |         | o tekrarın kalemin takvimindeki tarihi; `kalem` ile birlikte yazılır |
| `aciklama`  | `note`         |         | virgül ya da tırnak içeriyorsa çift tırnakla                         |
| `taksit`    | `installments` |         | kartla taksitli alımda taksit sayısı (2-48); `tutar` toplamdır       |

`taksit` sütunu isteğe bağlıdır: uygulama onu yalnız dosyada zaten varsa ya da taksitli bir işlem
eklenince yazar. Taksitler eşit bölünür, kuruş farkı son taksite eklenir; 1. taksit harcamanın
ekstresine, sonrakiler birer ay sonraki ekstrelere girer.

`kalem` + `planlanan` bir tekrarı "ödendi" yapar: tahmin o tekrarı artık beklemez. Kural sonradan
değişse de bu bağ bozulmaz.

## Uygulamanın dosyaya erişimi

Web arayüzü diske doğrudan erişemez. Okuma ve yazma Rust tarafındaki komutlarla yapılır ve:

- yalnız seçilen klasörün içinde, yalnız `.md`, `.yaml`, `.csv` dosyalarında çalışır;
- `..`, mutlak yol, ASCII dışı ad ve klasör dışına çıkan sembolik bağ/junction reddedilir;
- yazma önce aynı klasörde geçici bir dosyaya yapılır, diske zorlanır, sonra hedefin yerine konur
  (elektrik kesilse de dosya yarım kalmaz);
- yazmadan önce dosya yeniden okunur; bu arada dışarıda değişmişse yazılmaz, veri yeniden yüklenir.
