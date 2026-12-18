/**
 * Yapay zekâyla çizilmiş simgelerin çizim tarafı: `scrye.yaml` `ozel_simgeler:` eşlemi uygulama
 * genelinde bir kayıtta tutulur (Shell her çizimde günceller, `setAmountsHidden` gibi), `Glyph`
 * "@ad" gördüğünde buradan temizlenmiş SVG'yi alır. Temizlik (`iconSvg.ts`) metin başına bir kez
 * yapılır ve önbelleğe alınır; geçersiz metin null olur ve otomatik simgeye düşülür.
 */
import { sanitizeIconSvg } from "./iconSvg";

let registry: Readonly<Record<string, string>> = {};
const cache = new Map<string, string | null>();

export function setCustomIcons(icons: Readonly<Record<string, string>> | undefined): void {
  registry = icons ?? {};
}

/** Kayıttaki özel simgelerin adları (seçicideki "Çizdiklerin" ızgarası için). */
export function customIconIds(): string[] {
  return Object.keys(registry);
}

/** "@elektrik" → temizlenmiş SVG; özel simge değilse, kayıtta yoksa ya da bozuksa null. */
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
 * Tariften simge adı: Türkçe harfler ASCII'ye, boşluk ve işaretler tireye; en çok 40 karakter.
 * `taken` içinde varsa "-2", "-3"… eklenir. Boş kalırsa "simge".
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
