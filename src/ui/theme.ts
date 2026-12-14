/**
 * Tema (Faz 10). Üç tema: Gece (varsayılan), Gün, Lacivert. Tercih cihazda (`localStorage`)
 * tutulur, veri klasörüne yazılmaz. Tema `<html data-theme>` ile uygulanır; renkler ve yazı
 * tipi yalnız `index.css` içindeki değişkenlerden gelir.
 *
 * Geçiş: View Transitions API ile eski ekranın üstünde yeni tema açılır; varsayılan biçim
 * tıklanan noktadan büyüyen yumuşak kenarlı daire (Hyprland/swww "grow"). Diğer biçimler
 * (silme, dalga, merkez, rastgele, yok) `themeTransition.ts`'de. Hareket azaltma açıksa ya da
 * tarayıcı desteklemiyorsa tema anında değişir.
 */
import { useSyncExternalStore } from "react";
import {
  getTransition,
  resolveEffect,
  transitionPlan,
  type Effect,
  type Origin,
} from "./themeTransition";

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

export { coverRadius, type Origin } from "./themeTransition";

/** Geçişin başladığı nokta: tıklanan öğenin ortası; yoksa sağ üst köşe (tema düğmesi). */
export function originOf(el: Element | null | undefined): Origin | undefined {
  if (!el) return undefined;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

type ViewTransitionDoc = Document & {
  startViewTransition?: (cb: () => void) => { finished: Promise<void> };
};

/** Son çizilen biçim (Rastgele art arda aynısını seçmesin) ve süren geçişin sırası. */
let lastEffect: Effect | null = null;
let run = 0;
let setVars: string[] = [];

export function setTheme(theme: Theme, origin?: Origin): void {
  if (theme === current) return;
  const doc = typeof document === "undefined" ? undefined : (document as ViewTransitionDoc);
  const reduced =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  const effect = doc?.startViewTransition
    ? resolveEffect(getTransition(), reduced, Math.random, lastEffect)
    : null;
  if (!doc?.startViewTransition || !effect) {
    commit(theme);
    return;
  }
  lastEffect = effect;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const plan = transitionPlan(effect, origin ?? { x: w - 40, y: 32 }, w, h);
  const root = doc.documentElement;
  for (const name of setVars) root.style.removeProperty(name);
  setVars = Object.keys(plan.vars);
  for (const [name, value] of Object.entries(plan.vars)) root.style.setProperty(name, value);
  root.dataset.temaGecis = plan.effect;
  root.dataset.temaYon = plan.dir;
  const mine = ++run;
  const vt = doc.startViewTransition(() => commit(theme));
  void vt.finished.finally(() => {
    // Bu geçiş sürerken yenisi başladıysa temizlik yenisine kalır.
    if (mine !== run) return;
    delete root.dataset.temaGecis;
    delete root.dataset.temaYon;
    for (const name of setVars) root.style.removeProperty(name);
    setVars = [];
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
