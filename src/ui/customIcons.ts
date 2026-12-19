/**
 * The shell registers custom icons from scrye.yaml, and Glyph looks them up by @name.
 * Sanitized SVG is cached by source text. Invalid entries fall back to the automatic icon.
 */
import { sanitizeIconSvg } from "./iconSvg";

let registry: Readonly<Record<string, string>> = {};
const cache = new Map<string, string | null>();

export function setCustomIcons(icons: Readonly<Record<string, string>> | undefined): void {
  registry = icons ?? {};
}

/** Registered custom icon names for the picker. */
export function customIconIds(): string[] {
  return Object.keys(registry);
}

/** Returns sanitized SVG for a registered @name, or null if absent or invalid. */
export function customIconSvg(icon: string | undefined): string | null {
  if (!icon?.startsWith("@")) return null;
  const raw = registry[icon.slice(1)];
  if (!raw) return null;
  if (!cache.has(raw)) {
    let clean: string | null;
    try {
      clean = sanitizeIconSvg(raw);
    } catch {
      clean = null;
    }
    cache.set(raw, clean);
  }
  return cache.get(raw)!;
}

const TR_ASCII: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" };

/**
 * Builds an icon ID from the prompt, folding Turkish letters to ASCII and punctuation
 * to hyphens. Truncates to 40 characters, resolves collisions with numeric suffixes,
 * and falls back to "simge" for empty IDs.
 */
export function customIconId(prompt: string, taken: ReadonlySet<string>): string {
  const base =
    prompt
      .toLocaleLowerCase("tr")
      .replace(/[çğıöşü]/g, (c) => TR_ASCII[c]!)
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 34)
      .replace(/-+$/, "") || "simge";
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const id = `${base}-${n}`;
    if (!taken.has(id)) return id;
  }
}
