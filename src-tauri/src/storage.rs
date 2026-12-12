//! Veri klasörü: seçme, sınırlı okuma/yazma ve değişiklik izleme.
//!
//! Web tarafı diske doğrudan erişemez (fs eklentisi yok). Her yol burada denetlenir:
//! göreli, ASCII, `..` yok, uzantı listede ve gerçek konumu (sembolik bağlar çözülünce)
//! seçilen klasörün içinde. Yazma, geçici dosya + yerine koyma ile yapılır; elektrik
//! kesilse de dosya ya eski ya yeni hâliyle kalır, yarım kalmaz.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use notify_debouncer_full::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_full::{DebounceEventResult, Debouncer, RecommendedCache, new_debouncer};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

pub const CHANGED_EVENT: &str = "storage://changed";
const SETTINGS_FILE: &str = "settings.json";
const MAX_FILE_BYTES: u64 = 16 * 1024 * 1024;
const MAX_FILES: usize = 20_000;
const MAX_DEPTH: usize = 8;
const ALLOWED_EXTENSIONS: [&str; 3] = ["md", "yaml", "csv"];
const TMP_MARKER: &str = ".scrye-tmp-";
/// Adı kurala uymadığı için okunmayan dosyalar yalnız bu klasörlerde bildirilir (iki dil).
const KNOWN_DATA_DIRS: [&str; 4] = ["kurallar", "rules", "islemler", "transactions"];
const MAX_SKIPPED: usize = 1_000;

#[derive(Default)]
pub struct DataDir {
    inner: Mutex<Inner>,
}

#[derive(Default)]
struct Inner {
    root: Option<PathBuf>,
    from_env: bool,
    watcher: Option<Debouncer<RecommendedWatcher, RecommendedCache>>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DataDirInfo {
    path: Option<String>,
    from_env: bool,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Settings {
    pub(crate) data_dir: Option<PathBuf>,
}

// ---------- yol denetimi ----------

/// TS tarafındaki `isSafeRelativePath` ile aynı kural.
pub fn safe_relative_path(rel: &str) -> Result<Vec<&str>, String> {
    if rel.is_empty() || rel.len() > 255 {
        return Err(format!("Geçersiz yol: {rel}"));
    }
    let parts: Vec<&str> = rel.split('/').collect();
    let ok = parts.iter().all(|p| {
        !p.is_empty()
            && *p != "."
            && *p != ".."
            && p.bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'_' || b == b'-')
    });
    if ok {
        Ok(parts)
    } else {
        Err(format!("Geçersiz yol: {rel}"))
    }
}

fn has_allowed_extension(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| ALLOWED_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
}

/// Göreli yolu klasörün içinde mutlak yola çevirir; dışarı çıkıyorsa hata.
pub fn resolve(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let parts = safe_relative_path(rel)?;
    let mut path = root.to_path_buf();
    for p in parts {
        path.push(p);
    }
    if !has_allowed_extension(&path) {
        return Err(format!("İzin verilmeyen dosya türü: {rel}"));
    }
    // Var olan en yakın atayı çözüp kökün içinde mi diye bak (sembolik bağ / junction kaçışı).
    let canonical_root = root
        .canonicalize()
        .map_err(|e| format!("Veri klasörü açılamadı: {e}"))?;
    let mut probe = path.as_path();
    loop {
        if probe.exists() {
            let real = probe
                .canonicalize()
                .map_err(|e| format!("Yol çözülemedi: {e}"))?;
            if !real.starts_with(&canonical_root) {
                return Err(format!("Yol veri klasörünün dışına çıkıyor: {rel}"));
            }
            break;
        }
        match probe.parent() {
            Some(parent) => probe = parent,
            None => return Err(format!("Yol çözülemedi: {rel}")),
        }
    }
    Ok(path)
}

/// Mutlak yolu kökten göreli, "/" ayırıcılı metne çevirir; güvenli değilse None.
fn to_relative(root: &Path, path: &Path) -> Option<String> {
    let rel = path.strip_prefix(root).ok()?;
    let parts: Vec<&str> = rel
        .components()
        .map(|c| c.as_os_str().to_str())
        .collect::<Option<_>>()?;
    let joined = parts.join("/");
    safe_relative_path(&joined).ok()?;
    Some(joined)
}

// ---------- dosya işleri ----------

/// Klasör taraması: okunabilen dosyalar ve adı kurala uymadığı için atlananlar.
#[derive(Default, Debug, PartialEq)]
pub struct Listing {
    /// Güvenli göreli yollar (okuma/yazma komutlarının kabul ettiği).
    pub files: Vec<String>,
    /// Tanıdık veri klasörlerinde (kurallar, islemler…) uzantısı uygun ama adı ASCII kuralına
    /// uymayan (Türkçe harf, boşluk…) dosyalar; yalnız gösterim içindir, okunamaz.
    pub skipped: Vec<String>,
}

pub fn list_files(root: &Path) -> Result<Vec<String>, String> {
    Ok(scan(root)?.files)
}

pub fn scan(root: &Path) -> Result<Listing, String> {
    let mut out = Listing::default();
    walk(root, root, 0, &mut out)?;
    out.files.sort();
    out.skipped.sort();
    Ok(out)
}

/// Kurala uymayan adı gösterim için göreli metne çevirir; tanıdık bir veri klasöründe değilse None.
fn skipped_relative(root: &Path, path: &Path) -> Option<String> {
    let rel = path.strip_prefix(root).ok()?;
    let parts: Vec<String> = rel
        .components()
        .map(|c| c.as_os_str().to_string_lossy().into_owned())
        .collect();
    if parts.len() < 2 || !KNOWN_DATA_DIRS.contains(&parts[0].as_str()) {
        return None;
    }
    Some(parts.join("/"))
}

fn walk(root: &Path, dir: &Path, depth: usize, out: &mut Listing) -> Result<(), String> {
    if depth > MAX_DEPTH {
        return Ok(());
    }
    let entries = fs::read_dir(dir).map_err(|e| format!("Klasör okunamadı: {e}"))?;
    for entry in entries.flatten() {
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        // Sembolik bağlar izlenmez.
        if kind.is_symlink() {
            continue;
        }
        let path = entry.path();
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if kind.is_dir() {
            // Gizli klasörlerden yalnız kendi yedek klasörümüz listelenir (.obsidian, .git atlanır).
            if name.starts_with('.') && name != ".scrye" {
                continue;
            }
            walk(root, &path, depth + 1, out)?;
        } else if kind.is_file() && has_allowed_extension(&path) && !name.contains(TMP_MARKER) {
            if let Some(rel) = to_relative(root, &path) {
                out.files.push(rel);
                if out.files.len() > MAX_FILES {
                    return Err("Veri klasöründe çok fazla dosya var".into());
                }
            } else if out.skipped.len() < MAX_SKIPPED
                && let Some(rel) = skipped_relative(root, &path)
            {
                out.skipped.push(rel);
            }
        }
    }
    Ok(())
}

pub fn read_file(root: &Path, rel: &str) -> Result<Option<String>, String> {
    let path = resolve(root, rel)?;
    let meta = match fs::metadata(&path) {
        Ok(m) => m,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("{rel} okunamadı: {e}")),
    };
    if !meta.is_file() {
        return Err(format!("{rel} bir dosya değil"));
    }
    if meta.len() > MAX_FILE_BYTES {
        return Err(format!("{rel} çok büyük ({} bayt)", meta.len()));
    }
    let bytes = fs::read(&path).map_err(|e| format!("{rel} okunamadı: {e}"))?;
    String::from_utf8(bytes)
        .map(Some)
        .map_err(|_| format!("{rel} UTF-8 değil; dosyayı UTF-8 olarak kaydedin"))
}

static TMP_COUNTER: AtomicU64 = AtomicU64::new(0);

/// Geçici dosyaya yazar, diske zorlar, sonra hedefin yerine koyar.
pub fn write_atomic(root: &Path, rel: &str, content: &str) -> Result<(), String> {
    if content.len() as u64 > MAX_FILE_BYTES {
        return Err(format!("{rel} çok büyük"));
    }
    let path = resolve(root, rel)?;
    let parent = path.parent().ok_or("Geçersiz yol")?;
    fs::create_dir_all(parent).map_err(|e| format!("Klasör açılamadı: {e}"))?;
    // Klasör açıldıktan sonra yeniden denetle (araya sembolik bağ girmesin).
    resolve(root, rel)?;
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or("Geçersiz ad")?;
    let n = TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let tmp = parent.join(format!(".{name}{TMP_MARKER}{}-{n}", std::process::id()));

    let result = (|| -> std::io::Result<()> {
        let mut file = fs::File::create(&tmp)?;
        file.write_all(content.as_bytes())?;
        file.sync_all()?;
        drop(file);
        rename_with_retry(&tmp, &path)
    })();
    if let Err(e) = result {
        let _ = fs::remove_file(&tmp);
        return Err(format!("{rel} yazılamadı: {e}"));
    }
    Ok(())
}

/// Windows'ta hedef başka bir programda (ör. Obsidian, virüs tarayıcı) kısa süre açık
/// olabilir; yerine koyma birkaç kez denenir.
fn rename_with_retry(from: &Path, to: &Path) -> std::io::Result<()> {
    let mut last = None;
    for attempt in 0..6 {
        match fs::rename(from, to) {
            Ok(()) => return Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => {
                last = Some(e);
                std::thread::sleep(Duration::from_millis(40 * (attempt + 1)));
            }
            Err(e) => return Err(e),
        }
    }
    Err(last.unwrap_or_else(|| std::io::Error::other("yerine koyma başarısız")))
}

pub fn remove_file(root: &Path, rel: &str) -> Result<(), String> {
    let path = resolve(root, rel)?;
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("{rel} silinemedi: {e}")),
    }
}

/// İzleyiciden gelen mutlak yolları web tarafına gidecek göreli yollara çevirir.
pub fn changed_paths(root: &Path, paths: impl IntoIterator<Item = PathBuf>) -> Vec<String> {
    let mut out: Vec<String> = paths
        .into_iter()
        .filter(|p| {
            !p.file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.contains(TMP_MARKER))
        })
        .filter(|p| has_allowed_extension(p))
        .filter_map(|p| to_relative(root, &p))
        .collect();
    out.sort();
    out.dedup();
    out
}

/// Windows'ta canonicalize'ın eklediği `\\?\` önekini gösterimde atar.
fn display_path(path: &Path) -> String {
    let text = path.to_string_lossy();
    text.strip_prefix(r"\\?\").unwrap_or(&text).to_string()
}

// ---------- durum ----------

impl DataDir {
    fn root(&self) -> Result<PathBuf, String> {
        self.inner
            .lock()
            .map_err(|_| "Durum kilidi bozuk".to_string())?
            .root
            .clone()
            .ok_or_else(|| "Veri klasörü seçilmedi".to_string())
    }

    pub(crate) fn info(&self) -> DataDirInfo {
        let inner = self.inner.lock().expect("durum kilidi");
        DataDirInfo {
            path: inner.root.as_ref().map(|p| display_path(p)),
            from_env: inner.from_env,
        }
    }

    pub(crate) fn set_root(
        &self,
        app: &AppHandle,
        root: PathBuf,
        from_env: bool,
    ) -> Result<(), String> {
        let root = root
            .canonicalize()
            .map_err(|e| format!("Klasör açılamadı: {e}"))?;
        if !root.is_dir() {
            return Err("Seçilen yol bir klasör değil".into());
        }
        let watcher = start_watcher(app.clone(), root.clone())?;
        let mut inner = self
            .inner
            .lock()
            .map_err(|_| "Durum kilidi bozuk".to_string())?;
        inner.root = Some(root);
        inner.from_env = from_env;
        inner.watcher = Some(watcher);
        Ok(())
    }
}

fn start_watcher(
    app: AppHandle,
    root: PathBuf,
) -> Result<Debouncer<RecommendedWatcher, RecommendedCache>, String> {
    let watch_root = root.clone();
    let mut debouncer = new_debouncer(
        Duration::from_millis(300),
        None,
        move |result: DebounceEventResult| {
            let Ok(events) = result else { return };
            let paths = changed_paths(&root, events.into_iter().flat_map(|e| e.event.paths));
            if !paths.is_empty() {
                let _ = app.emit(CHANGED_EVENT, paths);
            }
        },
    )
    .map_err(|e| format!("Klasör izlenemedi: {e}"))?;
    debouncer
        .watch(&watch_root, RecursiveMode::Recursive)
        .map_err(|e| format!("Klasör izlenemedi: {e}"))?;
    Ok(debouncer)
}

fn settings_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|d| d.join(SETTINGS_FILE))
}

fn load_settings(app: &AppHandle) -> Settings {
    settings_path(app)
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

pub(crate) fn save_settings(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let path = settings_path(app).ok_or("Ayar klasörü bulunamadı")?;
    let dir = path.parent().ok_or("Ayar klasörü bulunamadı")?;
    fs::create_dir_all(dir).map_err(|e| format!("Ayar klasörü açılamadı: {e}"))?;
    let text = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    let tmp = dir.join(format!("{SETTINGS_FILE}{TMP_MARKER}"));
    fs::write(&tmp, text).map_err(|e| format!("Ayar yazılamadı: {e}"))?;
    rename_with_retry(&tmp, &path).map_err(|e| format!("Ayar yazılamadı: {e}"))
}

/// Açılışta: geliştirme derlemesinde `SCRYE_DATA_DIR` (duman testi, kaydedilmez),
/// yoksa son seçilen klasör.
pub fn restore(app: &AppHandle) {
    let state = app.state::<DataDir>();
    if cfg!(debug_assertions)
        && let Some(dir) = std::env::var_os("SCRYE_DATA_DIR")
    {
        if let Err(e) = state.set_root(app, PathBuf::from(dir), true) {
            eprintln!("SCRYE_DATA_DIR kullanılamadı: {e}");
        }
        return;
    }
    if let Some(dir) = load_settings(app).data_dir
        && let Err(e) = state.set_root(app, dir, false)
    {
        eprintln!("Kayıtlı veri klasörü açılamadı: {e}");
    }
}

// ---------- komutlar ----------

#[tauri::command]
pub fn data_dir_get(state: State<'_, DataDir>) -> DataDirInfo {
    state.info()
}

#[tauri::command]
pub async fn data_dir_pick(
    app: AppHandle,
    state: State<'_, DataDir>,
) -> Result<Option<DataDirInfo>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Scrye veri klasörünü seçin")
        .blocking_pick_folder();
    let Some(picked) = picked else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    state.set_root(&app, path, false)?;
    let root = state.root()?;
    save_settings(
        &app,
        &Settings {
            data_dir: Some(root),
        },
    )?;
    Ok(Some(state.info()))
}

/// Önerilen klasör: Belgeler/Scrye. Yalnız yolu verir, oluşturmaz.
fn default_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .document_dir()
        .map(|d| d.join("Scrye"))
        .map_err(|e| format!("Belgeler klasörü bulunamadı: {e}"))
}

#[tauri::command]
pub fn data_dir_default(app: AppHandle) -> Result<String, String> {
    Ok(default_dir(&app)?.to_string_lossy().into_owned())
}

/// Belgeler/Scrye klasörünü oluşturur (varsa dokunmaz) ve veri klasörü yapar.
#[tauri::command]
pub async fn data_dir_use_default(
    app: AppHandle,
    state: State<'_, DataDir>,
) -> Result<DataDirInfo, String> {
    let dir = default_dir(&app)?;
    fs::create_dir_all(&dir).map_err(|e| format!("Klasör oluşturulamadı: {e}"))?;
    state.set_root(&app, dir, false)?;
    let root = state.root()?;
    save_settings(
        &app,
        &Settings {
            data_dir: Some(root),
        },
    )?;
    Ok(state.info())
}

#[tauri::command]
pub async fn storage_list(state: State<'_, DataDir>) -> Result<Vec<String>, String> {
    list_files(&state.root()?)
}

/// Adı kural dışı olduğu için `storage_list`e girmeyen veri dosyaları (yalnız uyarı için).
#[tauri::command]
pub async fn storage_list_skipped(state: State<'_, DataDir>) -> Result<Vec<String>, String> {
    Ok(scan(&state.root()?)?.skipped)
}

#[tauri::command]
pub async fn storage_read(
    state: State<'_, DataDir>,
    path: String,
) -> Result<Option<String>, String> {
    read_file(&state.root()?, &path)
}

#[tauri::command]
pub async fn storage_write(
    state: State<'_, DataDir>,
    path: String,
    content: String,
) -> Result<(), String> {
    write_atomic(&state.root()?, &path, &content)
}

#[tauri::command]
pub async fn storage_remove(state: State<'_, DataDir>, path: String) -> Result<(), String> {
    remove_file(&state.root()?, &path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("scrye-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir.canonicalize().unwrap()
    }

    #[test]
    fn path_rules_match_typescript() {
        for ok in [
            "kurallar/kira.md",
            "islemler/2026/2026-12.csv",
            ".scrye/yedek/surum-1/a.md",
        ] {
            assert!(safe_relative_path(ok).is_ok(), "{ok}");
        }
        for bad in [
            "../x",
            "a/../b",
            "/etc/passwd",
            "C:/x",
            "a\\b",
            "a//b",
            "kurallar/kıra.md",
            "a b",
            "",
        ] {
            assert!(safe_relative_path(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn extension_is_restricted() {
        let root = temp_root("ext");
        assert!(resolve(&root, "a.exe").is_err());
        assert!(resolve(&root, "a").is_err());
        assert!(resolve(&root, "a.MD").is_ok());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn write_read_list_remove() {
        let root = temp_root("rw");
        assert_eq!(read_file(&root, "kurallar/kira.md").unwrap(), None);
        write_atomic(&root, "kurallar/kira.md", "---\nad: Kira\n---\n").unwrap();
        write_atomic(&root, "kurallar/kira.md", "---\nad: Kira 2\n---\n").unwrap();
        write_atomic(&root, "islemler/2026/2026-12.csv", "id\n").unwrap();
        fs::write(root.join("not.txt"), "x").unwrap();
        fs::create_dir_all(root.join(".obsidian")).unwrap();
        fs::write(root.join(".obsidian/a.md"), "x").unwrap();
        assert_eq!(
            read_file(&root, "kurallar/kira.md").unwrap().as_deref(),
            Some("---\nad: Kira 2\n---\n")
        );
        assert_eq!(
            list_files(&root).unwrap(),
            vec!["islemler/2026/2026-12.csv", "kurallar/kira.md"]
        );
        // Geçici dosya kalmadı.
        let leftovers: Vec<_> = fs::read_dir(root.join("kurallar")).unwrap().collect();
        assert_eq!(leftovers.len(), 1);
        remove_file(&root, "kurallar/kira.md").unwrap();
        remove_file(&root, "kurallar/kira.md").unwrap();
        assert_eq!(read_file(&root, "kurallar/kira.md").unwrap(), None);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn unsafe_names_are_reported_not_listed() {
        let root = temp_root("skipped");
        fs::create_dir_all(root.join("kurallar")).unwrap();
        fs::create_dir_all(root.join("islemler/2026 eski")).unwrap();
        fs::create_dir_all(root.join("notlar")).unwrap();
        for name in [
            "kurallar/öğle-çay.md",
            "kurallar/Kira Ödemesi.md",
            "kurallar/BUYUK.MD",
            "kurallar/kira.md",
            "kurallar/resim çay.png",
            "islemler/2026 eski/2026-01.CSV",
            "notlar/çay.md",
            "kök çay.md",
        ] {
            fs::write(root.join(name), "x").unwrap();
        }
        fs::write(
            root.join("kurallar")
                .join(format!(".öğle.md{TMP_MARKER}1-0")),
            "x",
        )
        .unwrap();
        let listing = scan(&root).unwrap();
        assert_eq!(listing.files, vec!["kurallar/BUYUK.MD", "kurallar/kira.md"]);
        assert_eq!(
            listing.skipped,
            vec![
                "islemler/2026 eski/2026-01.CSV",
                "kurallar/Kira Ödemesi.md",
                "kurallar/öğle-çay.md",
            ]
        );
        assert_eq!(list_files(&root).unwrap(), listing.files);
        // Okuma/yazma kuralı gevşemedi: atlanan adlar yine reddedilir.
        for rel in &listing.skipped {
            assert!(read_file(&root, rel).is_err(), "{rel}");
            assert!(write_atomic(&root, rel, "y").is_err(), "{rel}");
            assert!(remove_file(&root, rel).is_err(), "{rel}");
        }
        assert_eq!(
            fs::read_to_string(root.join("kurallar/öğle-çay.md")).unwrap(),
            "x"
        );
        // Büyük harfli uzantılı ASCII ad okunur.
        assert_eq!(
            read_file(&root, "kurallar/BUYUK.MD").unwrap().as_deref(),
            Some("x")
        );
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn rejects_non_utf8_and_directories() {
        let root = temp_root("utf8");
        fs::write(root.join("a.csv"), [0xff, 0xfe, 0x00]).unwrap();
        assert!(read_file(&root, "a.csv").unwrap_err().contains("UTF-8"));
        fs::create_dir_all(root.join("d.md")).unwrap();
        assert!(read_file(&root, "d.md").is_err());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn changed_paths_filters_temp_and_foreign() {
        let root = temp_root("changed");
        let paths = vec![
            root.join("kurallar").join("kira.md"),
            root.join("kurallar")
                .join(format!(".kira.md{TMP_MARKER}1-0")),
            root.join("kurallar").join("kira.md"),
            root.join("resim.png"),
            PathBuf::from("/baska/yer/a.md"),
        ];
        assert_eq!(changed_paths(&root, paths), vec!["kurallar/kira.md"]);
        fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn symlink_escape_is_rejected() {
        let root = temp_root("link");
        let outside = temp_root("outside");
        std::os::unix::fs::symlink(&outside, root.join("kurallar")).unwrap();
        assert!(resolve(&root, "kurallar/a.md").is_err());
        assert!(write_atomic(&root, "kurallar/a.md", "x").is_err());
        assert!(list_files(&root).unwrap().is_empty());
        fs::remove_dir_all(root).unwrap();
        fs::remove_dir_all(outside).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn junction_escape_is_rejected() {
        let root = temp_root("junction");
        let outside = temp_root("junction-out");
        let status = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(root.join("kurallar"))
            .arg(&outside)
            .output()
            .unwrap();
        assert!(status.status.success(), "mklink /J başarısız");
        assert!(resolve(&root, "kurallar/a.md").is_err());
        assert!(write_atomic(&root, "kurallar/a.md", "x").is_err());
        let _ = fs::remove_dir(root.join("kurallar"));
        fs::remove_dir_all(root).unwrap();
        fs::remove_dir_all(outside).unwrap();
    }
}
