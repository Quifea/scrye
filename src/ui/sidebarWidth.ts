/** Reads saved sidebar width and handles resizing, collapsing, and keyboard steps. */

/** Width in icon mode. */
export const SIDEBAR_NARROW = 72;
export const SIDEBAR_MIN = 200;
export const SIDEBAR_MAX = 360;
export const SIDEBAR_DEFAULT = 248;
/** Dragging below this width switches to icon mode. */
export const SIDEBAR_SNAP = 140;
const STEP = 16;

export interface SidebarSize {
  narrow: boolean;
  /** Expanded width retained when the sidebar collapses. */
  width: number;
}

const clamp = (w: number) => Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(w)));

/** Parses the saved width, using the default for invalid values. */
export function readSidebarWidth(stored: string | null): number {
  if (stored === null) return SIDEBAR_DEFAULT;
  const n = Number(stored);
  return Number.isFinite(n) && n > 0 ? clamp(n) : SIDEBAR_DEFAULT;
}

/**
 * Dragging below the threshold collapses the sidebar and retains its expanded width.
 * Above the threshold, clamps the expanded width to the supported range.
 */
export function resizeSidebar(raw: number, remembered: number): SidebarSize {
  if (raw < SIDEBAR_SNAP) return { narrow: true, width: remembered };
  return { narrow: false, width: clamp(raw) };
}

/**
 * Arrow keys resize by 16 px. Left at minimum width collapses and Right reopens.
 * Home collapses, End sets maximum width, and unrelated keys return null.
 */
export function stepSidebar(key: string, size: SidebarSize): SidebarSize | null {
  switch (key) {
    case "ArrowLeft":
      if (size.narrow) return null;
      return size.width <= SIDEBAR_MIN
        ? { narrow: true, width: size.width }
        : { narrow: false, width: clamp(size.width - STEP) };
    case "ArrowRight":
      if (size.narrow) return { narrow: false, width: size.width };
      return { narrow: false, width: clamp(size.width + STEP) };
    case "Home":
      return { narrow: true, width: size.width };
    case "End":
      return { narrow: false, width: SIDEBAR_MAX };
    default:
      return null;
  }
}
