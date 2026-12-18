/**
 * Kenar çubuğu genişliği: saklanan değeri okuma, sürüklerken sınırlama ve simge moduna geçiş,
 * klavyeyle adım. Saf; çizim `Sidebar.tsx`'te.
 */

/** Simge modundaki genişlik. */
export const SIDEBAR_NARROW = 72;
export const SIDEBAR_MIN = 200;
export const SIDEBAR_MAX = 360;
export const SIDEBAR_DEFAULT = 248;
/** Sürüklenen genişlik bunun altına inerse simge moduna geçilir. */
export const SIDEBAR_SNAP = 140;
const STEP = 16;

export interface SidebarSize {
  narrow: boolean;
  /** Geniş moddaki genişlik; simge modunda da hatırlanır. */
  width: number;
}

const clamp = (w: number) => Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(w)));

/** `localStorage` değerini sayıya çevirir; bozuksa varsayılan. */
export function readSidebarWidth(stored: string | null): number {
  if (stored === null) return SIDEBAR_DEFAULT;
  const n = Number(stored);
  return Number.isFinite(n) && n > 0 ? clamp(n) : SIDEBAR_DEFAULT;
}

/**
 * Sürüklenen ham genişlikten yeni durum. Eşiğin altı simge modu (geniş genişlik korunur),
 * üstü sınırlar içinde geniş mod.
 */
export function resizeSidebar(raw: number, remembered: number): SidebarSize {
  if (raw < SIDEBAR_SNAP) return { narrow: true, width: remembered };
  return { narrow: false, width: clamp(raw) };
}

/**
 * Tutamaç odaktayken tuşlar: ←/→ 16 px, Home simge modu, End en geniş. Sol ok en dar genişlikte
 * simge moduna geçer; simge modunda sağ ok geri açar. İlgisiz tuşta null.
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
