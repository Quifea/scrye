/**
 * Pencere ve görev çubuğu simgesi seçili temayı izler (Faz 14). Masaüstünde Rust `app_icon_set`
 * komutu çağrılır; tarayıcıda (web demosu) yapılacak bir şey yoktur. Hata sessiz geçer: simge
 * yalnız görünüştür, uygulamanın çalışmasını engellememeli.
 */
import { invoke } from "@tauri-apps/api/core";
import type { Theme } from "./theme";

const IN_TAURI = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

let last: Theme | null = null;

export async function syncAppIcon(theme: Theme): Promise<void> {
  if (!IN_TAURI || theme === last) return;
  last = theme;
  try {
    await invoke("app_icon_set", { theme });
  } catch (e) {
    last = null;
    console.warn("Pencere simgesi değiştirilemedi:", e);
  }
}
