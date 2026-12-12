/**
 * Masaüstü adaptörü: dosya işleri Rust komutlarıyla yapılır (src-tauri/src/storage.rs).
 * Web tarafı diske doğrudan erişemez; Rust her yolu seçilen veri klasörüyle sınırlar.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { StorageAdapter } from "./adapter";

export const CHANGED_EVENT = "storage://changed";

export interface DataDirInfo {
  path: string | null;
  /** Yol SCRYE_DATA_DIR ortam değişkeninden geldi (yalnız geliştirme derlemesi, duman testi). */
  fromEnv: boolean;
}

export const dataDir = {
  get: () => invoke<DataDirInfo>("data_dir_get"),
  /** Klasör seçme penceresi açar; iptal edilirse null. */
  pick: () => invoke<DataDirInfo | null>("data_dir_pick"),
  /** Önerilen klasörün yolu (Belgeler/Scrye); oluşturmaz. */
  defaultPath: () => invoke<string>("data_dir_default"),
  /** Belgeler/Scrye klasörünü oluşturup veri klasörü yapar. */
  useDefault: () => invoke<DataDirInfo>("data_dir_use_default"),
};

export class TauriAdapter implements StorageAdapter {
  list(): Promise<string[]> {
    return invoke<string[]>("storage_list");
  }

  listSkipped(): Promise<string[]> {
    return invoke<string[]>("storage_list_skipped");
  }

  read(path: string): Promise<string | null> {
    return invoke<string | null>("storage_read", { path });
  }

  write(path: string, content: string): Promise<void> {
    return invoke("storage_write", { path, content });
  }

  remove(path: string): Promise<void> {
    return invoke("storage_remove", { path });
  }

  async watch(onChange: (paths: string[]) => void): Promise<() => void> {
    return listen<string[]>(CHANGED_EVENT, (event) => onChange(event.payload));
  }
}
