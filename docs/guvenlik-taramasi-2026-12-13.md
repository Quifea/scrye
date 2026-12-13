# Güvenlik taraması — 2026-12-13

Kapsam: bağımlılık denetimi, Tauri izinleri ve CSP, Rust komutlarında yol/uzantı denetimi,
dağıtım iş akışı. Yalnız rapor; kod ve bağımlılık değiştirilmedi. Taban: `855a5c4`.

## Araçlar

| Araç                   | Sonuç                                           |
| ---------------------- | ----------------------------------------------- |
| `npm audit --omit=dev` | 0 açık                                          |
| `npm audit` (tam)      | 0 açık                                          |
| `cargo audit`          | **Çalışmadı**: kurulu değil (kurulum yapılmadı) |
| `osv-scanner`          | **Çalışmadı**: kurulu değil                     |

Rust tarafı (431 paket, `Cargo.lock`; tauri 2.13.0, wry 0.58.2, tauri-plugin-dialog 2.9.0)
araçla denetlenmedi; bu raporun en büyük boşluğu budur.

## Bulgular (önem sırasıyla)

### 1. Orta — Rust bağımlılıkları denetimsiz

`cargo audit` / `osv-scanner` yok, CI'da da bir adım yok. Öneri: CI'a
`rustsec/audit-check` ya da `cargo install cargo-audit && cargo audit` adımı; yerelde bir kez
`cargo audit` çalıştırılması.

### 2. Orta — Paketler imzasız, bütünlük kanıtı yok

Release taslağındaki kurulum dosyaları imzasız (bilinçli karar, README'de yazılı). Kullanıcı
indirdiği dosyanın gerçekten bu depodan çıktığını doğrulayamaz. Öneri: Release gövdesine
SHA-256 özetleri eklemek ya da `actions/attest-build-provenance` ile köken kanıtı üretmek;
ileride Windows için kod imzalama.

### 3. Düşük-Orta — İş akışındaki action'lar etikete sabitli, SHA'ya değil

`release.yml` ve `ci.yml` `@v4`, `@v1`, `@stable`, `@v2` kullanıyor. Release işinin
`contents: write` yetkisi var; ele geçirilmiş bir action etiketi Release'e zararlı dosya
yükleyebilir. Öneri: en azından `tauri-apps/tauri-action` ve `dtolnay/rust-toolchain`'i commit
SHA'sına sabitlemek, Dependabot ile güncel tutmak. (Olumlu: iş akışında kullanıcı girdisi
`run:` içine yazılmıyor; yazma yetkisi yalnız release işinde.)

### 4. Düşük — Uygulama komutları capability ile sınırlanmamış

`capabilities/default.json` yalnız `core:default` veriyor; dialog eklentisinin JS izinleri
verilmemiş (iyi: pencereler Rust'tan açılıyor). Ancak uygulamanın kendi 12 komutu
(`storage_*`, `export_save`, `import_pick`, `restore_new_folder`, `data_dir_*`)
Tauri 2'de varsayılan olarak her pencereye açık; `build.rs` `AppManifest::commands` ile
listelemiyor. Uzak içerik yüklenmediği için risk düşük. Öneri: `tauri_build::try_build` +
`AppManifest::new().commands(&[...])` ve capability'de `allow-*` ile açık izin.

### 5. Düşük — CSP'de `style-src 'unsafe-inline'`

`script-src` için `unsafe-inline`/`unsafe-eval` yok, `connect-src` yalnız IPC; dış istek yok.
Satır içi stil izni betik çalıştırmaz, en fazla CSS ile arayüz yanıltma/veri sızdırma
denemelerine yüzey bırakır (dış bağlantı engelli olduğu için sızdırma da kapalı). Kabul
edilebilir; kaynakta `dangerouslySetInnerHTML`/`innerHTML`/`eval` kullanımı bulunmadı.

### 6. Düşük — `restore_new_folder` toplam boyut/dosya sayısı sınırı yok

Her dosya `write_atomic` ile 16 MB'a ve yol kurallarına bağlı, ama haritadaki dosya sayısı ve
toplam bayt sınırsız. Kaynak kullanıcının seçtiği yedek ve hedef boş klasör olduğundan etkisi
disk doldurmakla sınırlı. Öneri: `MAX_FILES` (20 000) sınırını burada da uygulamak.

### 7. Bilgi — Yol denetimi sağlam; küçük TOCTOU penceresi

`safe_relative_path` yalnız ASCII alfa-sayısal, `.`, `_`, `-` kabul ediyor; `..`, boş parça,
mutlak yol ve ters bölü giremiyor. `resolve` uzantıyı izin listesine bağlıyor ve var olan en
yakın atayı `canonicalize` ederek sembolik bağ/junction kaçışını engelliyor (testli). Yazmada
klasör açıldıktan sonra yeniden denetleniyor. Denetim ile `rename` arasında klasörün bağa
çevrilmesi kuramsal olarak mümkün; bunu yapabilecek saldırgan zaten kullanıcının dosyalarına
yazabildiğinden pratik risk yok.

`transfer.rs`: uzantılar sabit listeye bağlı (`zip`, `scrye`, `json`, `csv`), içe aktarma 32 MB
ile sınırlı, seçilen dosyanın uzantısı yeniden denetleniyor; dışa aktarmada hedef yolu kullanıcı
pencerede seçiyor. `SCRYE_TRANSFER_DIR` / `SCRYE_DATA_DIR` yalnız debug derlemede okunuyor.

## Özet

Bilinen açık bağımlılık yok (npm). Asıl eksikler süreçle ilgili: Rust bağımlılık denetimi
yapılmadı ve dağıtılan paketlerin bütünlüğü kanıtlanamıyor. Kodda yüksek önemli bulgu yok.

## Kapatılanlar (2026-12-13)

| Bulgu                          | Durum            | Değişiklik                                                                                                                                                                                                                                                                                                                              |
| ------------------------------ | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Rust bağımlılıkları         | CI'da kapatıldı  | `ci.yml`'e `audit` işi: `cargo-audit` 0.23.0 (`--locked`) kurulur, `src-tauri`'de `cargo audit` çalışır. Push/PR'a ek olarak haftalık (Pazartesi 06:00 UTC). Yerelde hâlâ çalıştırılmadı; ilk sonuç CI'da görülecek.                                                                                                                    |
| 2. Bütünlük kanıtı             | Kısmen kapatıldı | `release.yml`'e `checksums` işi: taslak Release'in dosyalarını indirir, `SHA256SUMS.txt` üretip aynı Release'e yükler; `actions/attest-build-provenance` ile köken kanıtı üretir. Attestation özel depoda yalnız GitHub Enterprise Cloud'da çalıştığından adım depo herkese açıkken çalışır. Kod imzalama yok (bilinçli karar sürüyor). |
| 3. Etikete sabit action'lar    | Kapatıldı        | `ci.yml`, `pages.yml`, `release.yml`'deki tüm action'lar 40 haneli commit SHA'sına sabit, sürüm yorumda; `actions/checkout`'ta `persist-credentials: false`. `pages.yml`'de `pages`/`id-token` yazma izni yalnız `deploy` işinde; `release.yml`'de `contents: write` yalnız `publish` ve `checksums` işlerinde.                         |
| 4. Komutlar capability dışında | Kapatıldı        | `build.rs` `tauri_build::try_build` + `AppManifest::new().commands(&[...])` ile 12 komutu listeler (`permissions/autogenerated/` üretilir); `capabilities/default.json` yalnız `main` penceresine `core:default` + 12 `allow-*` izni verir. Listede olmayan yeni komut, izin verilmeden çağrılamaz.                                     |
| 5. CSP `style-src`             | Açık (kabul)     | Değişmedi.                                                                                                                                                                                                                                                                                                                              |
| 6. Geri yükleme sınırı         | Kapatıldı        | `restore_new_folder` klasör penceresi açılmadan önce en çok 10.000 dosya ve toplam 200 MB içerik kabul eder (`check_restore_limits`, testli: sınırda geçer, bir fazlası reddedilir).                                                                                                                                                    |
| 7. TOCTOU penceresi            | Açık (bilgi)     | Değişmedi; pratik risk yok.                                                                                                                                                                                                                                                                                                             |

Doğrulama (`src-tauri`): `cargo build`, `cargo test` (10 test), `cargo clippy --all-targets -- -D warnings`,
`cargo fmt --check` temiz; `npm run smoke` (ekran dışı pencere, `tauri.smoke.conf.json`) 11 adım geçti,
yani capability arayüzün kullandığı hiçbir komutu engellemiyor. İş akışları `yaml` ile ayrıştırıldı
(sabitlenmemiş `uses:` yok); iş akışları tetiklenmedi, CI'daki ilk koşu henüz görülmedi.
