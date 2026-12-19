/** React hooks for subscribing to language changes. */
import { useSyncExternalStore } from "react";
import { getLang, subscribeLang, t, type Dict, type Lang } from "./index";

export function useLang(): Lang {
  return useSyncExternalStore(subscribeLang, getLang, getLang);
}

/** Returns the active dictionary and rerenders when the language changes. */
export function useT(): Dict {
  return t(useLang());
}
