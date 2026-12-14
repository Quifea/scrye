/**
 * Tema geçiş biçimleri (Faz 11), swww'deki gibi: Daire (tıklanan noktadan büyür, varsayılan),
 * Silme (açılı, yumuşak kenarlı perde), Dalga (dalgalı kenarlı perde), Merkez (ekranın ortasından
 * pencere oranında elips), Rastgele (her seferinde dördünden biri, art arda aynısı gelmez) ve Yok
 * (anında). Tercih cihazda (`localStorage`, `scrye.gecis`) tutulur.
 *
 * Çizim tamamen CSS'te (index.css, `data-tema-gecis`): yeni tema `::view-transition-new(root)`
 * üstünde bir maskeyle açılır, maskenin kenarı kayıtlı `--tema-acik` uzunluğuyla ilerler. Bu
 * dosya yalnız saf hesapları (bitiş uzunluğu, açı, dalga şeridi) ve tercihi tutar; hareket
 * azaltma açıksa `resolveEffect` hiçbir biçim döndürmez, tema anında değişir.
 */
import { useSyncExternalStore } from "react";

export const TRANSITIONS = ["daire", "silme", "dalga", "merkez", "rastgele", "yok"] as const;
export type Transition = (typeof TRANSITIONS)[number];
/** Gerçekten çizilen biçimler (Rastgele bunlardan birini seçer). */
export const EFFECTS = ["daire", "silme", "dalga", "merkez"] as const;
export type Effect = (typeof EFFECTS)[number];
export const DEFAULT_TRANSITION: Transition = "daire";

const KEY = "scrye.gecis";

/** Geçişin başladığı nokta: tıklanan öğenin ortası. */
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
    // Depolama kapalıysa tercih yalnız bu oturumda geçerli.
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
 * Saf: seçimden çizilecek biçime. Hareket azaltma ya da "Yok" → `null` (anında). Rastgele, bir
 * önceki biçimi tekrar etmeden kalan üçünden birini seçer; `rand` [0, 1) döndürür.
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

/** Saf: merkezden en uzak köşeye uzaklık (dairenin ekranı tamamen örtmesi için). */
export function coverRadius(o: Origin, w: number, h: number): number {
  const dx = Math.max(o.x, w - o.x);
  const dy = Math.max(o.y, h - o.y);
  return Math.ceil(Math.hypot(dx, dy));
}

/**
 * Saf: CSS `linear-gradient(<açı>)` çizgisinin uzunluğu (0%'dan 100%'e), w×h kutuda. Silme
 * perdesinin kenarı bu uzunluğu geçince ekran tamamen örtülür.
 */
export function gradientLength(angleDeg: number, w: number, h: number): number {
  const a = (angleDeg * Math.PI) / 180;
  // Kayan nokta artığı (sin π ≈ 1e-16) bir piksel fazla saymasın.
  return Math.ceil(Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)) - 1e-9);
}

/**
 * Saf: silmenin açısı. Perde tıklanan tarafın kenarından gelir (sağ üstteki tema düğmesinden
 * basılınca sağdan sola), hafif eğik: düz bir çizgiden daha yumuşak görünür.
 */
export function wipeAngle(o: Origin, w: number): number {
  return o.x > w / 2 ? 256 : 104;
}

/** Yumuşak kenar genişliği (px); maskenin saydamdan opağa geçtiği bant. */
export const SOFT_EDGE = 70;
/** Dalga şeridi: genişlik (dalganın gezdiği bant + bulanıklık) ve bir dalga boyu (px). */
export const WAVE_STRIP = 160;
export const WAVE_LENGTH = 240;
const WAVE_MID = 70;
const WAVE_AMP = 34;
const WAVE_BLUR = 9;

/** Biçim başına süre (ms). */
export const DURATIONS: Record<Effect, number> = {
  daire: 850,
  silme: 750,
  dalga: 1000,
  merkez: 800,
};

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Saf: dalga şeridi maskesi (SVG). Şerit `WAVE_STRIP` genişliğinde, `WAVE_LENGTH` boyunda ve dikey
 * olarak döşenir; sinüs eğrisinin bir yanı opak, öbür yanı saydam, kenar bulanık. Şekil kutunun
 * bir dalga boyu üstüne ve altına taşar ki bulanıklık döşeme sınırında dikiş bırakmasın.
 * `dir = "sag"`: perde soldan sağa ilerler (eğrinin solu opak); `"sol"`: aynası.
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

/** Saf: SVG'yi CSS `url()` içine güvenle koymak için veri adresi. */
export function svgUrl(svg: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export interface TransitionPlan {
  effect: Effect;
  /** Perdenin yönü (yalnız silme ve dalga için anlamlı). */
  dir: "sag" | "sol";
  /** `<html>` üstüne yazılacak CSS değişkenleri. */
  vars: Record<string, string>;
}

/**
 * Saf: biçim, başlangıç noktası ve pencere boyutundan CSS değişkenleri. `--tema-r` maskenin
 * kenarının gideceği son uzunluktur; her biçimde ekranı yumuşak kenarıyla birlikte tamamen örter.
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
      // Elips, pencere oranında; durak uzunlukları yatay yarıçap boyunca ölçülür. Köşeye
      // ulaşan elipsin yatay yarıçapı (w/2)·√2.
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
