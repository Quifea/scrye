/**
 * Yapay zekâ simgesi için Rust komutlarına köprü (`src-tauri/src/ai.rs`). Anahtar arayüze hiç
 * gelmez: yalnız "kayıtlı mı" bilgisi döner. Tarayıcı demosunda (Tauri yok) özellik kapalıdır.
 */
import { invoke } from "@tauri-apps/api/core";

export const AI_AVAILABLE = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export type AiErrorCode =
  | "key_missing"
  | "key_format"
  | "key_invalid"
  | "quota"
  | "network"
  | "empty"
  | "prompt"
  | "store"
  | "other";

export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    /** Ham hata metni; yalnız beklenmeyen hatada kullanıcıya gösterilir. */
    readonly detail = "",
  ) {
    super(code);
  }
}

function toAiError(err: unknown): AiError {
  const text = String(err);
  const known: AiErrorCode[] = [
    "key_missing",
    "key_format",
    "key_invalid",
    "quota",
    "network",
    "empty",
    "prompt",
  ];
  const code = known.find((c) => text === c) ?? (text.startsWith("store:") ? "store" : "other");
  return new AiError(code, text.slice(0, 200));
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (err) {
    throw toAiError(err);
  }
}

export const aiKeyStatus = () => call<boolean>("ai_key_status");
export const aiKeySet = (key: string) => call<void>("ai_key_set", { key });
export const aiKeyDelete = () => call<void>("ai_key_delete");
/** Modelin ham metni; çağıran `sanitizeIconSvg` ile temizler. */
export const aiIcon = (prompt: string) => call<string>("ai_icon", { prompt });
/** Tarife uyan Lucide adları, modelin ham metni; çağıran `parseIconNames` ile doğrular. */
export const aiIconNames = (prompt: string) => call<string>("ai_icon_names", { prompt });
