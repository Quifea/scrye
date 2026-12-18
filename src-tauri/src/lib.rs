mod ai;
mod appicon;
mod storage;
mod transfer;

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
            storage::storage_list_skipped,
            storage::storage_read,
            storage::storage_write,
            storage::storage_remove,
            transfer::export_save,
            transfer::import_pick,
            transfer::restore_new_folder,
            ai::ai_key_status,
            ai::ai_key_set,
            ai::ai_key_delete,
            ai::ai_icon,
            ai::ai_icon_names,
            appicon::app_icon_set,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
