/**
 * Yapay zekâ simge seçicisinin hazır simge yolu (Lilith 12-18: modelin kendi çizimi "pizza"yı
 * tanınmaz çizdi). Model tarife uyan Lucide adlarını önerir; burada ad listeyle doğrulanır ve
 * simge, çizilmiş simgelerle aynı biçimde (SVG metni) kurulur, ardından `sanitizeIconSvg`'den
 * geçer. Saf modül: Lucide verisi çağırandan gelir.
 */

export type IconNode = readonly (readonly [string, Readonly<Record<string, string>>])[];

/** Modelin "pizza, slice, Utensils" gibi metninden geçerli, tekrarsız en çok `max` ad. */
export function parseIconNames(
  text: string,
  isKnown: (name: string) => boolean,
  max = 3,
): string[] {
  const out: string[] = [];
  for (const raw of text.split(/[\s,;|]+/)) {
    const name = raw
      .replace(/^[`"'*\-\d.)]+|[`"'*.]+$/g, "")
      .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
      .toLowerCase();
    if (!name || out.includes(name) || !isKnown(name)) continue;
    out.push(name);
    if (out.length === max) break;
  }
  return out;
}

const esc = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Lucide düğümlerinden SVG metni (renk/çizgi niteliği yok; tema ve temizleyici verir). */
export function iconNodeToSvg(node: IconNode): string {
  const body = node
    .map(([tag, attrs]) => {
      const a = Object.entries(attrs)
        .map(([k, v]) => ` ${k}="${esc(String(v))}"`)
        .join("");
      return `<${tag}${a}/>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body}</svg>`;
}
