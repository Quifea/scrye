/**
 * UI dictionaries share the type inferred from `tr.ts`, so key mismatches fail type checking.
 * Formatters accept an explicit language or use the current one. Tests default to Turkish
 * unless they initialize the language. React subscribes through `useT` and `useLang`.
 * The `dil` setting in scrye.yaml controls the separate data language.
 */
import { en } from "./en";
import { tr, type Dict } from "./tr";

export type { Dict } from "./tr";

export type Lang = "tr" | "en";

export const LANGS: readonly Lang[] = ["tr", "en"];

/** Key for the saved UI language. */
export const LANG_KEY = "scrye.lang";

const DICTS: Record<Lang, Dict> = { tr, en };

/** Intl locale for currency and number formatting. */
export const LOCALES: Record<Lang, string> = { tr: "tr-TR", en: "en-GB" };

let current: Lang = "tr";
const listeners = new Set<() => void>();

/** Prefer the saved choice, then the folder language, then English. */
export function detectLang(stored: string | null | undefined, folderLang?: Lang): Lang {
  if (stored === "tr" || stored === "en") return stored;
  return folderLang ?? "en";
}

/** Browser storage may be unavailable in Node tests. */
function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function readStored(): string | null {
  try {
    return storage()?.getItem(LANG_KEY) ?? null;
  } catch {
    return null;
  }
}

function applyDocumentLang(lang: Lang): void {
  if (typeof document !== "undefined") document.documentElement.lang = lang;
}

let choice: string | null = null;

/** Initialize before the first render, before the data folder is loaded. */
export function initLang(): Lang {
  choice = readStored();
  current = detectLang(choice);
  applyDocumentLang(current);
  return current;
}

/** Apply the folder language without saving it as a user preference. */
export function applyFolderLang(folderLang: Lang): void {
  applyLang(detectLang(choice, folderLang));
}

export function getLang(): Lang {
  return current;
}

/** Update and persist the language, set `<html lang>`, and notify subscribers. */
export function setLang(lang: Lang): void {
  choice = lang;
  try {
    storage()?.setItem(LANG_KEY, lang);
  } catch {
    // The setting still applies for this session if saving fails.
  }
  applyLang(lang);
}

function applyLang(lang: Lang): void {
  if (lang === current) return;
  current = lang;
  applyDocumentLang(lang);
  for (const l of listeners) l();
}

export function subscribeLang(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Get the dictionary for the requested or active language. */
export function t(lang: Lang = current): Dict {
  return DICTS[lang];
}

export function localeOf(lang: Lang = current): string {
  return LOCALES[lang];
}
