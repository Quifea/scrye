/**
 * Bridge to AI icon commands in `src-tauri/src/ai.rs`. The frontend receives only key status. The
 * browser demo disables the feature.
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
    /** Raw diagnostic shown to the user only for unexpected errors. */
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
/** Raw model output. The caller sanitizes it with `sanitizeIconSvg`. */
export const aiIcon = (prompt: string) => call<string>("ai_icon", { prompt });
/** Raw Lucide suggestions. The caller validates the names with `parseIconNames`. */
export const aiIconNames = (prompt: string) => call<string>("ai_icon_names", { prompt });
