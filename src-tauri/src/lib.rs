mod storage;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(storage::DataDir::default())
        .setup(|app| {
            storage::restore(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            storage::data_dir_get,
            storage::data_dir_pick,
            storage::data_dir_default,
            storage::data_dir_use_default,
            storage::storage_list,
            storage::storage_read,
            storage::storage_write,
            storage::storage_remove,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
