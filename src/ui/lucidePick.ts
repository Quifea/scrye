/**
 * Validates suggested Lucide names against the caller's icon data and serializes the icons
 * to SVG for sanitization with the same pipeline as custom artwork.
 */

export type IconNode = readonly (readonly [string, Readonly<Record<string, string>>])[];

/** Extracts up to max valid, unique icon names from a model response. */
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

/** Serializes Lucide nodes to SVG. The theme and sanitizer supply presentation attributes. */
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
