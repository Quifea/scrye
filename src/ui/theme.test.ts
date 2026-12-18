import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { coverRadius, DEFAULT_THEME, parseTheme, SWATCHES, THEMES } from "./theme";

describe("tema", () => {
  it("varsayılan Gece; bilinmeyen değer varsayılana düşer", () => {
    expect(THEMES).toEqual(["gece", "gun", "limon", "deniz", "alacakaranlik"]);
    expect(DEFAULT_THEME).toBe("gece");
    expect(parseTheme(null)).toBe("gece");
    expect(parseTheme("almanak")).toBe("gece");
    expect(parseTheme(42)).toBe("gece");
    for (const th of THEMES) expect(parseTheme(th)).toBe(th);
  });

  it.each([
    ["lacivert", "deniz"],
    ["alacakaranlik", "alacakaranlik"],
    ["gece", "gece"],
    ["yok", "gece"],
  ])("tema degerini cozumler (%s -> %s)", (raw, expected) => {
    expect(parseTheme(raw)).toBe(expected);
  });

  it("CSS'te her teman\u0131n se\u00e7icisi var", () => {
    const css = readFileSync(join(import.meta.dirname, "../index.css"), "utf8");
    for (const theme of THEMES) expect(css).toContain(`[data-theme="${theme}"]`);
    expect(css).not.toMatch(/\[data-theme\s*=\s*["']?lacivert\b/);
  });

  it("her temanın seçici örneği var", () => {
    for (const th of THEMES) expect(SWATCHES[th].accent).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("geçiş dairesi merkezden en uzak köşeye ulaşır", () => {
    expect(coverRadius({ x: 0, y: 0 }, 300, 400)).toBe(500);
    expect(coverRadius({ x: 300, y: 400 }, 300, 400)).toBe(500);
    expect(coverRadius({ x: 150, y: 200 }, 300, 400)).toBe(250);
  });
});
