/**
 * Tema (Faz 10). Beş tema: Monokrom gece (varsayılan), Monokrom gün, Limon gece (eski varsayılan), Derin deniz,
 * Alacakaranlık. Tercih cihazda (`localStorage`) tutulur, veri klasörüne yazılmaz. Eski
 * `lacivert` tercihi okunurken `deniz` olarak yorumlanır. Tema `<html data-theme>` ile
 * uygulanır; renkler ve yazı tipi yalnız `index.css` içindeki değişkenlerden gelir.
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

export const THEMES = ["gece", "gun", "limon", "deniz", "alacakaranlik"] as const;
export type Theme = (typeof THEMES)[number];
export const DEFAULT_THEME: Theme = "gece";

/** Önizleme renkleri (seçicideki küçük örnekler): zemin, yüzey, vurgu. `index.css` ile aynı. */
export const SWATCHES: Record<Theme, { bg: string; surface: string; accent: string }> = {
  gece: { bg: "#131416", surface: "#1c1d20", accent: "#dddbd4" },
  gun: { bg: "#ecebe6", surface: "#f8f7f3", accent: "#26282c" },
  limon: { bg: "#0c0d0f", surface: "#16171b", accent: "#c8f25a" },
  deniz: { bg: "#0e1b22", surface: "#14262f", accent: "#e9a84a" },
  alacakaranlik: { bg: "#1d1726", surface: "#272033", accent: "#f0a07a" },
};

const KEY = "scrye.tema";

export function parseTheme(raw: unknown): Theme {
  if (raw === "lacivert") return "deniz";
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
