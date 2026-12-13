/**
 * Arayüz dili: küçük, bağımlılıksız katman. Sözlükler `tr.ts` (kaynak) ve `en.ts`; `en`'in tipi
 * `typeof tr`'den türer, eksik ya da fazla anahtar derlemede yakalanır.
 *
 * Seçili dil modül düzeyinde tutulur (gizlilik modundaki gibi): saf fonksiyonlar `lang`
 * parametresi alır, verilmezse o anki dili kullanır. Testlerde `initLang` çağrılmadığı için dil
 * Türkçedir. React tarafı `useT`/`useLang` ile değişikliğe abone olur (`./react`).
 *
 * Veri dosyalarının dili (`scrye.yaml` `dil`) ayrıdır; bu katman yalnız ekrandaki metindir.
 */
import { en } from "./en";
import { tr, type Dict } from "./tr";

export type { Dict } from "./tr";

export type Lang = "tr" | "en";

export const LANGS: readonly Lang[] = ["tr", "en"];

/** localStorage anahtarı. */
export const LANG_KEY = "scrye.lang";

const DICTS: Record<Lang, Dict> = { tr, en };

/** Para ve sayı biçimi için Intl yerel ayarı. */
export const LOCALES: Record<Lang, string> = { tr: "tr-TR", en: "en-GB" };

let current: Lang = "tr";
const listeners = new Set<() => void>();

/** Kayıtlı seçim yoksa tarayıcı dili: "tr" ile başlıyorsa Türkçe, değilse İngilizce. */
export function detectLang(stored: string | null | undefined, browser: string | undefined): Lang {
  if (stored === "tr" || stored === "en") return stored;
  return browser?.toLowerCase().startsWith("tr") ? "tr" : "en";
}

/** Tarayıcı deposu; Node'da (testler) yok sayılır. */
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

/** Uygulama açılırken bir kez: kayıtlı seçim ya da tarayıcı dili. */
export function initLang(): Lang {
  const nav = typeof navigator !== "undefined" ? navigator.language : undefined;
  current = detectLang(readStored(), nav);
  applyDocumentLang(current);
  return current;
}

export function getLang(): Lang {
  return current;
}

/** Dili değiştirir, kaydeder, `<html lang>`'ı günceller ve aboneleri uyarır. */
export function setLang(lang: Lang): void {
  if (lang === current) return;
  current = lang;
  try {
    storage()?.setItem(LANG_KEY, lang);
  } catch {
    // Kaydedilemezse yalnız bu oturum için geçerli.
  }
  applyDocumentLang(lang);
  for (const l of listeners) l();
}

export function subscribeLang(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Saf erişim: dilin sözlüğü (verilmezse o anki dil). */
export function t(lang: Lang = current): Dict {
  return DICTS[lang];
}

export function localeOf(lang: Lang = current): string {
  return LOCALES[lang];
}
