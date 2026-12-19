import { readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { sanitizeIconSvg } from "./iconSvg";
import { iconNodeToSvg, parseIconNames, type IconNode } from "./lucidePick";

const known = new Set(["pizza", "utensils", "shopping-cart", "zap"]);
const isKnown = (n: string) => known.has(n);

describe("parseIconNames", () => {
  it("Keeps known names in order from a comma-separated list", () => {
    expect(parseIconNames("pizza, slice, utensils", isKnown)).toEqual(["pizza", "utensils"]);
  });
  it("Normalizes PascalCase, quotes, and bullets and removes duplicates", () => {
    expect(parseIconNames('1. `ShoppingCart`\n- "pizza"\n* pizza', isKnown)).toEqual([
      "shopping-cart",
      "pizza",
    ]);
  });
  it("Returns at most max matches and an empty list without matches", () => {
    expect(parseIconNames("zap pizza utensils shopping-cart", isKnown, 2)).toEqual([
      "zap",
      "pizza",
    ]);
    expect(parseIconNames("bilinmeyen başka", isKnown)).toEqual([]);
  });
});

describe("iconNodeToSvg", () => {
  it("Serializes nodes to SVG and escapes quotes", () => {
    const svg = iconNodeToSvg([
      ["circle", { cx: "12", cy: "12", r: "3" }],
      ["path", { d: 'M2 2"x' }],
    ]);
    expect(svg).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M2 2&quot;x"/></svg>',
    );
  });

  it("Sanitizes every icon in the installed Lucide set", async () => {
    const dir = path.resolve(import.meta.dirname, "../../node_modules/lucide-react/dist/esm/icons");
    const failed: string[] = [];
    let count = 0;
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".mjs"))) {
      const mod = (await import(pathToFileURL(path.join(dir, file)).href)) as {
        __iconData?: { name: string; node: IconNode };
      };
      if (!mod.__iconData) continue;
      count++;
      try {
        sanitizeIconSvg(iconNodeToSvg(mod.__iconData.node));
      } catch {
        failed.push(mod.__iconData.name);
      }
    }
    expect(count).toBeGreaterThan(1000);
    expect(failed).toEqual([]);
  }, 120_000);
});
