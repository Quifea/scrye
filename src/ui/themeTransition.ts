/**
 * Stores the theme transition preference in localStorage. CSS reveals the incoming theme
 * with a mask driven by --tema-acik. This module supplies the geometry for circle, wipe,
 * wave, and centered ellipse effects. Reduced motion switches themes immediately.
 */
import { useSyncExternalStore } from "react";

export const TRANSITIONS = ["daire", "silme", "dalga", "merkez", "rastgele", "yok"] as const;
export type Transition = (typeof TRANSITIONS)[number];
/** Animated effects eligible for random selection. */
export const EFFECTS = ["daire", "silme", "dalga", "merkez"] as const;
export type Effect = (typeof EFFECTS)[number];
export const DEFAULT_TRANSITION: Transition = "daire";

const KEY = "scrye.gecis";

/** Starts the transition at the clicked element's center. */
export type Origin = { x: number; y: number };

export function parseTransition(raw: unknown): Transition {
  return typeof raw === "string" && (TRANSITIONS as readonly string[]).includes(raw)
    ? (raw as Transition)
    : DEFAULT_TRANSITION;
}

function readStored(): Transition {
  try {
    return parseTransition(localStorage.getItem(KEY));
  } catch {
    return DEFAULT_TRANSITION;
  }
}

const listeners = new Set<() => void>();
let current: Transition = typeof localStorage === "undefined" ? DEFAULT_TRANSITION : readStored();

export function getTransition(): Transition {
  return current;
}

export function setTransition(next: Transition): void {
  if (next === current) return;
  current = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Keep the preference for this session when storage is unavailable.
  }
  for (const fn of listeners) fn();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const getSnapshot = () => current;

export function useTransition(): Transition {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * Resolves the effect, returning null for reduced motion or None. Random excludes the
 * previous effect and expects rand to return a value in [0, 1).
 */
export function resolveEffect(
  choice: Transition,
  reduced: boolean,
  rand: () => number = Math.random,
  last?: Effect | null,
): Effect | null {
  if (reduced || choice === "yok") return null;
  if (choice !== "rastgele") return choice;
  const pool = EFFECTS.filter((e) => e !== last);
  const i = Math.min(pool.length - 1, Math.floor(rand() * pool.length));
  return pool[Math.max(0, i)] ?? "daire";
}

/** Radius needed for a circle to cover the farthest corner. */
export function coverRadius(o: Origin, w: number, h: number): number {
  const dx = Math.max(o.x, w - o.x);
  const dy = Math.max(o.y, h - o.y);
  return Math.ceil(Math.hypot(dx, dy));
}

/**
 * Computes the CSS gradient line length across the viewport. Moving the wipe edge past
 * that length covers the screen.
 */
export function gradientLength(angleDeg: number, w: number, h: number): number {
  const a = (angleDeg * Math.PI) / 180;
  // Keep floating-point residue from adding a pixel.
  return Math.ceil(Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)) - 1e-9);
}

/** Angles the wipe slightly and starts it from the side that was clicked. */
export function wipeAngle(o: Origin, w: number): number {
  return o.x > w / 2 ? 256 : 104;
}

/** Width in pixels of the mask's transition from transparent to opaque. */
export const SOFT_EDGE = 70;
/** Wave strip width, including blur, and wavelength in pixels. */
export const WAVE_STRIP = 160;
export const WAVE_LENGTH = 240;
const WAVE_MID = 70;
const WAVE_AMP = 34;
const WAVE_BLUR = 9;

/** Duration in milliseconds for each effect. */
export const DURATIONS: Record<Effect, number> = {
  daire: 850,
  silme: 750,
  dalga: 1000,
  merkez: 800,
};

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Builds a vertically tiled SVG wave mask with one opaque side and a blurred edge.
 * The shape extends one wavelength above and below the tile to prevent seams.
 * The "sag" direction reveals left to right, and "sol" mirrors it.
 */
export function waveMaskSvg(dir: "sag" | "sol"): string {
  const pts: string[] = [];
  for (let y = -WAVE_LENGTH; y <= 2 * WAVE_LENGTH; y += 10) {
    const x = WAVE_MID + WAVE_AMP * Math.sin((2 * Math.PI * y) / WAVE_LENGTH);
    pts.push(`${r1(dir === "sag" ? x : WAVE_STRIP - x)} ${y}`);
  }
  const edge = dir === "sag" ? -40 : WAVE_STRIP + 40;
  const d = `M${edge} ${-WAVE_LENGTH}L${pts.join("L")}L${edge} ${2 * WAVE_LENGTH}Z`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WAVE_STRIP}" height="${WAVE_LENGTH}">` +
    `<filter id="b" filterUnits="userSpaceOnUse" x="-80" y="${-WAVE_LENGTH}" ` +
    `width="${WAVE_STRIP + 160}" height="${3 * WAVE_LENGTH}">` +
    `<feGaussianBlur stdDeviation="${WAVE_BLUR}"/></filter>` +
    `<path d="${d}" fill="#000" filter="url(#b)"/></svg>`
  );
}

/** Encodes SVG as a data URL for CSS url(). */
export function svgUrl(svg: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export interface TransitionPlan {
  effect: Effect;
  /** Direction used by the wipe and wave effects. */
  dir: "sag" | "sol";
  /** CSS variables applied to the html element. */
  vars: Record<string, string>;
}

/**
 * Computes mask variables from the effect, origin, and viewport. The final mask extent,
 * --tema-r, covers the viewport including the soft edge.
 */
export function transitionPlan(effect: Effect, o: Origin, w: number, h: number): TransitionPlan {
  const base: Record<string, string> = {
    "--tema-sure": `${DURATIONS[effect]}ms`,
    "--tema-yumusak": `${SOFT_EDGE}px`,
  };
  const dir: "sag" | "sol" = o.x > w / 2 ? "sol" : "sag";
  switch (effect) {
    case "daire":
      return {
        effect,
        dir,
        vars: {
          ...base,
          "--tema-x": `${r1(o.x)}px`,
          "--tema-y": `${r1(o.y)}px`,
          "--tema-r": `${coverRadius(o, w, h) + SOFT_EDGE + 10}px`,
        },
      };
    case "merkez":
      // The ellipse matches the viewport aspect ratio. Its horizontal radius at a corner
      // is half the viewport width times the square root of two.
      return {
        effect,
        dir,
        vars: { ...base, "--tema-r": `${Math.ceil((w / 2) * Math.SQRT2) + SOFT_EDGE + 10}px` },
      };
    case "silme": {
      const angle = wipeAngle(o, w);
      return {
        effect,
        dir,
        vars: {
          ...base,
          "--tema-aci": `${angle}deg`,
          "--tema-r": `${gradientLength(angle, w, h) + SOFT_EDGE + 10}px`,
        },
      };
    }
    case "dalga":
      return {
        effect,
        dir,
        vars: {
          ...base,
          "--tema-serit": `${WAVE_STRIP}px`,
          "--tema-dalga-boy": `${WAVE_LENGTH}px`,
          "--tema-dalga-img": svgUrl(waveMaskSvg(dir)),
          "--tema-r": `${w + WAVE_STRIP}px`,
        },
      };
  }
}
