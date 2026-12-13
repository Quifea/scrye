import { describe, expect, it } from "vitest";
import { coverRadius, DEFAULT_THEME, parseTheme, SWATCHES, THEMES } from "./theme";

describe("tema", () => {
  it("varsayılan Gece; bilinmeyen değer varsayılana düşer", () => {
    expect(DEFAULT_THEME).toBe("gece");
    expect(parseTheme(null)).toBe("gece");
    expect(parseTheme("almanak")).toBe("gece");
    expect(parseTheme(42)).toBe("gece");
    for (const th of THEMES) expect(parseTheme(th)).toBe(th);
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
