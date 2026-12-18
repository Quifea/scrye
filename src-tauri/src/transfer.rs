//! Dışa ve içe aktarma: veri klasörünün dışına dosya kaydetme ve dışarıdan dosya okuma.
//!
//! Web arayüzü diske doğrudan erişemez; kaydetme ve açma pencereleri buradan açılır, yalnız
//! bilinen uzantılarla. Geliştirme derlemesinde `SCRYE_TRANSFER_DIR` verilirse (duman testi)
//! pencere açılmaz: kayıt o klasöre yazılır, içe aktarma oradaki `ice-aktar.<uzanti>` dosyasını okur.

use std::collections::BTreeMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use crate::storage::{DataDir, DataDirInfo, Settings, save_settings, write_atomic};

/// İçe aktarılacak dosya için üst sınır.
const MAX_IMPORT_BYTES: u64 = 32 * 1024 * 1024;

/// Yedekten geri yüklemede en çok dosya sayısı.
const MAX_RESTORE_FILES: usize = 10_000;

/// Yedekten geri yüklemede toplam içerik üst sınırı (bayt).
const MAX_RESTORE_BYTES: u64 = 200 * 1024 * 1024;

/// Geri yüklenecek dosya haritasının sayı ve toplam boyut sınırlarını denetler.
fn check_restore_limits(files: &BTreeMap<String, String>) -> Result<(), String> {
    if files.len() > MAX_RESTORE_FILES {
        return Err(format!(
            "Yedekte çok fazla dosya var (en çok {MAX_RESTORE_FILES})"
        ));
    }
    let total: u64 = files.values().map(|t| t.len() as u64).sum();
    if total > MAX_RESTORE_BYTES {
        return Err("Yedek çok büyük (toplam en çok 200 MB)".into());
    }
    Ok(())
}

/// Uzantı → pencere filtresi adı.
fn filter_name(ext: &str) -> Result<&'static str, String> {
    match ext {
        "zip" => Ok("Scrye yedeği"),
        "scrye" => Ok("Şifreli Scrye yedeği"),
        "json" => Ok("JSON"),
        "csv" => Ok("CSV"),
        "ics" => Ok("Takvim (iCalendar)"),
        _ => Err(format!("Desteklenmeyen uzantı: {ext}")),
    }
}

fn test_dir() -> Option<PathBuf> {
    if cfg!(debug_assertions) {
        std::env::var_os("SCRYE_TRANSFER_DIR").map(PathBuf::from)
    } else {
        None
    }
}

/// Bayt dizisini geçici dosya + yerine koyma ile yazar.
fn write_bytes(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let dir = path.parent().ok_or("Geçersiz yol")?;
    let tmp = dir.join(format!(
        ".{}.scrye-tmp",
        path.file_name().and_then(|n| n.to_str()).unwrap_or("dosya")
    ));
    let mut f = fs::File::create(&tmp).map_err(|e| format!("Dosya yazılamadı: {e}"))?;
    f.write_all(bytes)
        .and_then(|_| f.sync_all())
        .map_err(|e| format!("Dosya yazılamadı: {e}"))?;
    drop(f);
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("Dosya yazılamadı: {e}")
    })
}

/// Kaydetme penceresiyle dosya yazar. Vazgeçilirse `None`, yoksa kaydedilen yol.
#[tauri::command]
pub async fn export_save(
    app: AppHandle,
    name: String,
    ext: String,
    bytes: Vec<u8>,
) -> Result<Option<String>, String> {
    let filter = filter_name(&ext)?;
    let target = if let Some(dir) = test_dir() {
        Some(dir.join(format!("disa-aktar.{ext}")))
    } else {
        app.dialog()
            .file()
            .set_title("Nereye kaydedilsin?")
            .set_file_name(&name)
            .add_filter(filter, &[ext.as_str()])
            .blocking_save_file()
            .map(|p| p.into_path().map_err(|e| e.to_string()))
            .transpose()?
    };
    let Some(mut path) = target else {
        return Ok(None);
    };
    if path.extension().and_then(|e| e.to_str()) != Some(ext.as_str()) {
        path.set_extension(&ext);
    }
    write_bytes(&path, &bytes)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[derive(Serialize)]
pub struct PickedFile {
    name: String,
    bytes: Vec<u8>,
}

/// Açma penceresiyle bir dosya okur. `exts`: izin verilen uzantılar (zip, scrye, json, csv).
#[tauri::command]
pub async fn import_pick(app: AppHandle, exts: Vec<String>) -> Result<Option<PickedFile>, String> {
    let mut names = Vec::new();
    for e in &exts {
        names.push(filter_name(e)?);
    }
    let path = if let Some(dir) = test_dir() {
        exts.iter()
            .map(|e| dir.join(format!("ice-aktar.{e}")))
            .find(|p| p.is_file())
    } else {
        let refs: Vec<&str> = exts.iter().map(String::as_str).collect();
        app.dialog()
            .file()
            .set_title("İçe aktarılacak dosyayı seçin")
            .add_filter(names.join(", "), &refs)
            .blocking_pick_file()
            .map(|p| p.into_path().map_err(|e| e.to_string()))
            .transpose()?
    };
    let Some(path) = path else {
        return Ok(None);
    };
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    if !exts.contains(&ext) {
        return Err(format!("Bu dosya türü seçilemez: .{ext}"));
    }
    let size = fs::metadata(&path).map_err(|e| e.to_string())?.len();
    if size > MAX_IMPORT_BYTES {
        return Err("Dosya çok büyük (en çok 32 MB)".into());
    }
    let bytes = fs::read(&path).map_err(|e| format!("Dosya okunamadı: {e}"))?;
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("dosya")
        .to_string();
    Ok(Some(PickedFile { name, bytes }))
}

/// Yedeği yeni bir klasöre açar: boş klasör seçilir (ya da oluşturulur), dosyalar yazılır ve
/// klasör veri klasörü yapılır. Vazgeçilirse `None`.
#[tauri::command]
pub async fn restore_new_folder(
    app: AppHandle,
    state: State<'_, DataDir>,
    files: BTreeMap<String, String>,
) -> Result<Option<DataDirInfo>, String> {
    check_restore_limits(&files)?;
    let dir = if let Some(dir) = test_dir() {
        let d = dir.join("geri-yukleme");
        fs::create_dir_all(&d).map_err(|e| e.to_string())?;
        Some(d)
    } else {
        app.dialog()
            .file()
            .set_title("Yedek hangi boş klasöre açılsın?")
            .blocking_pick_folder()
            .map(|p| p.into_path().map_err(|e| e.to_string()))
            .transpose()?
    };
    let Some(dir) = dir else {
        return Ok(None);
    };
    let not_empty = fs::read_dir(&dir)
        .map_err(|e| format!("Klasör açılamadı: {e}"))?
        .next()
        .is_some();
    if not_empty {
        return Err("Seçilen klasör boş değil; yedek yalnız boş klasöre açılır".into());
    }
    let root = dir
        .canonicalize()
        .map_err(|e| format!("Klasör açılamadı: {e}"))?;
    for (rel, text) in &files {
        write_atomic(&root, rel, text)?;
    }
    let from_env = test_dir().is_some();
    state.set_root(&app, root.clone(), from_env)?;
    if !from_env {
        save_settings(
            &app,
            &Settings {
                data_dir: Some(root),
            },
        )?;
    }
    Ok(Some(state.info()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn yalniz_bilinen_uzantilar() {
        assert!(filter_name("zip").is_ok());
        assert!(filter_name("scrye").is_ok());
        assert!(filter_name("exe").is_err());
        assert!(filter_name("").is_err());
    }

    #[test]
    fn geri_yukleme_sinirlari() {
        let mut files = BTreeMap::new();
        files.insert("a.md".to_string(), "x".repeat(10));
        assert!(check_restore_limits(&files).is_ok());

        let cok: BTreeMap<String, String> = (0..=MAX_RESTORE_FILES)
            .map(|i| (format!("d/{i}.md"), String::new()))
            .collect();
        assert!(check_restore_limits(&cok).is_err());
        let sinirda: BTreeMap<String, String> = (0..MAX_RESTORE_FILES)
            .map(|i| (format!("d/{i}.md"), String::new()))
            .collect();
        assert!(check_restore_limits(&sinirda).is_ok());

        let parca = "x".repeat(16 * 1024 * 1024);
        let buyuk: BTreeMap<String, String> = (0..13)
            .map(|i| (format!("b/{i}.md"), parca.clone()))
            .collect();
        assert!(check_restore_limits(&buyuk).is_err());
        let tam: BTreeMap<String, String> = (0..12)
            .map(|i| (format!("b/{i}.md"), parca.clone()))
            .collect();
        assert!(check_restore_limits(&tam).is_ok());
    }

    #[test]
    fn bayt_yazma_yerine_koyar() {
        let dir = std::env::temp_dir().join(format!("scrye-transfer-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let p = dir.join("a.zip");
        write_bytes(&p, &[1, 2, 3]).unwrap();
        write_bytes(&p, &[4]).unwrap();
        assert_eq!(fs::read(&p).unwrap(), vec![4]);
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
        fs::remove_dir_all(&dir).unwrap();
    }
}
