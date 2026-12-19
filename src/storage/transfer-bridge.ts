/**
 * Reads and saves files outside the data folder using native dialogs on desktop
 * and browser downloads and file selection in the web demo.
 */
import { invoke } from "@tauri-apps/api/core";
import type { DataDirInfo } from "./tauri-adapter";

export type TransferExt = "zip" | "scrye" | "json" | "csv" | "ics";

const IN_TAURI = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const MIME: Record<TransferExt, string> = {
  zip: "application/zip",
  scrye: "application/octet-stream",
  json: "application/json",
  csv: "text/csv",
  ics: "text/calendar",
};

/** Saves the file and returns its path, or its filename in the browser. Returns null on cancel. */
export async function saveFile(
  name: string,
  ext: TransferExt,
  bytes: Uint8Array,
): Promise<string | null> {
  if (IN_TAURI) {
    return invoke<string | null>("export_save", { name, ext, bytes: Array.from(bytes) });
  }
  const blob = new Blob([bytes as BlobPart], { type: MIME[ext] });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}

export interface PickedFile {
  name: string;
  bytes: Uint8Array;
}

/** Opens the file picker and returns null if canceled. */
export async function pickFile(exts: TransferExt[]): Promise<PickedFile | null> {
  if (IN_TAURI) {
    const picked = await invoke<{ name: string; bytes: number[] } | null>("import_pick", { exts });
    return picked ? { name: picked.name, bytes: Uint8Array.from(picked.bytes) } : null;
  }
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = exts.map((e) => `.${e}`).join(",");
    input.onchange = async () => {
      const file = input.files?.[0];
      resolve(file ? { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) } : null);
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

/** Restores a backup to a new empty folder and selects it as the data folder on desktop. */
export async function restoreToNewFolder(
  files: Record<string, string>,
): Promise<DataDirInfo | null> {
  if (!IN_TAURI) throw new Error("Yeni klasöre açma yalnız masaüstü uygulamasında var");
  return invoke<DataDirInfo | null>("restore_new_folder", { files });
}

export const canRestoreToNewFolder = IN_TAURI;
