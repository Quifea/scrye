/**
 * Tema (Faz 10). Üç tema: Gece (varsayılan), Gün, Lacivert. Tercih cihazda (`localStorage`)
 * tutulur, veri klasörüne yazılmaz. Tema `<html data-theme>` ile uygulanır; renkler ve yazı
 * tipi yalnız `index.css` içindeki değişkenlerden gelir.
 *
 * Geçiş: View Transitions API ile eski ekranın üstünde yeni tema, tıklanan noktadan yumuşak
 * kenarlı bir daire olarak büyür (Hyprland/swww "grow" geçişi gibi). Hareket azaltma açıksa ya
 * da tarayıcı desteklemiyorsa tema anında değişir.
 */
import { useSyncExternalStore } from "react";

export const THEMES = ["gece", "gun", "lacivert"] as const;
export type Theme = (typeof THEMES)[number];
export const DEFAULT_THEME: Theme = "gece";

/** Önizleme renkleri (seçicideki küçük örnekler): zemin, yüzey, vurgu. `index.css` ile aynı. */
export const SWATCHES: Record<Theme, { bg: string; surface: string; accent: string }> = {
  gece: { bg: "#0c0d0f", surface: "#16171b", accent: "#c8f25a" },
  gun: { bg: "#f3f4f1", surface: "#ffffff", accent: "#1f6b5c" },
  lacivert: { bg: "#0e1024", surface: "#161933", accent: "#8b6cff" },
};

const KEY = "scrye.tema";

export function parseTheme(raw: unknown): Theme {
  return typeof raw === "string" && (THEMES as readonly string[]).includes(raw)
    ? (raw as Theme)
    : DEFAULT_THEME;
}

function readStored(): Theme {
  try {
    return parseTheme(localStorage.getItem(KEY));
  } catch {
    return DEFAULT_THEME;
  }
}

const listeners = new Set<() => void>();
let current: Theme = typeof localStorage === "undefined" ? DEFAULT_THEME : readStored();

function apply(theme: Theme): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
}

/** İlk çizimden önce çağrılır (main.tsx): kayıtlı tema ekrana boyanmadan uygulanır. */
export function initTheme(): void {
  apply(current);
}

function commit(theme: Theme): void {
  current = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Depolama kapalıysa tercih yalnız bu oturumda geçerli.
  }
  apply(theme);
  for (const fn of listeners) fn();
}

/** Geçiş dairesinin merkezi: tıklanan öğenin ortası; yoksa sağ üst köşe. */
export type Origin = { x: number; y: number };

export function originOf(el: Element | null | undefined): Origin | undefined {
  if (!el) return undefined;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Saf: merkezden en uzak köşeye uzaklık (dairenin ekranı tamamen örtmesi için). */
export function coverRadius(o: Origin, w: number, h: number): number {
  const dx = Math.max(o.x, w - o.x);
  const dy = Math.max(o.y, h - o.y);
  return Math.ceil(Math.hypot(dx, dy));
}

type ViewTransitionDoc = Document & {
  startViewTransition?: (cb: () => void) => { finished: Promise<void> };
};

export function setTheme(theme: Theme, origin?: Origin): void {
  if (theme === current) return;
  const doc = typeof document === "undefined" ? undefined : (document as ViewTransitionDoc);
  const reduced =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!doc?.startViewTransition || reduced) {
    commit(theme);
    return;
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  const o = origin ?? { x: w - 40, y: 32 };
  const root = doc.documentElement;
  root.style.setProperty("--tema-x", `${o.x}px`);
  root.style.setProperty("--tema-y", `${o.y}px`);
  root.style.setProperty("--tema-r", `${coverRadius(o, w, h) + 80}px`);
  root.dataset.temaGecis = "";
  const vt = doc.startViewTransition(() => commit(theme));
  void vt.finished.finally(() => {
    delete root.dataset.temaGecis;
  });
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const getSnapshot = () => current;

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
