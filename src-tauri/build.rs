/// Uygulamanın kendi komutları. Burada listelenen komutlar için `allow-<komut>` /
/// `deny-<komut>` izinleri üretilir ve yalnız capability'de izin verilenler pencereye açılır.
/// `lib.rs`'teki `generate_handler!` listesiyle aynı tutulmalı.
const COMMANDS: &[&str] = &[
    "data_dir_get",
    "data_dir_pick",
    "data_dir_default",
    "data_dir_use_default",
    "storage_list",
    "storage_list_skipped",
    "storage_read",
    "storage_write",
    "storage_remove",
    "export_save",
    "import_pick",
    "restore_new_folder",
    "ai_key_status",
    "ai_key_set",
    "ai_key_delete",
    "ai_icon",
    "ai_icon_names",
    "app_icon_set",
];

fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("tauri-build başarısız");
}
