/**
 * Desktop storage adapter backed by Rust commands in src-tauri/src/storage.rs.
 * Rust confines file access to the selected data folder.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { StorageAdapter } from "./adapter";

export const CHANGED_EVENT = "storage://changed";

export interface DataDirInfo {
  path: string | null;
  /** The path came from SCRYE_DATA_DIR, available only in debug builds for smoke tests. */
  fromEnv: boolean;
}

export const dataDir = {
  get: () => invoke<DataDirInfo>("data_dir_get"),
  /** Opens the folder picker and returns null if canceled. */
  pick: () => invoke<DataDirInfo | null>("data_dir_pick"),
  /** Returns the suggested Documents/Scrye path without creating it. */
  defaultPath: () => invoke<string>("data_dir_default"),
  /** Creates Documents/Scrye and selects it as the data folder. */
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
