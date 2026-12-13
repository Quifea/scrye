/** React bağı: dil değişince bileşen yeniden çizilir. */
import { useSyncExternalStore } from "react";
import { getLang, subscribeLang, t, type Dict, type Lang } from "./index";

export function useLang(): Lang {
  return useSyncExternalStore(subscribeLang, getLang, getLang);
}

/** O anki dilin sözlüğü; dil değişince bileşen yeniden çizilir. */
export function useT(): Dict {
  return t(useLang());
}
