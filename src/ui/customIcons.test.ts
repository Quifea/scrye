import { describe, expect, it } from "vitest";
import { customIconId, customIconIds, customIconSvg, setCustomIcons } from "./customIcons";

describe("customIconId", () => {
  it("Converts Turkish letters to ASCII and spaces to hyphens, adding a suffix on collision", () => {
    expect(customIconId("Kedi maması", new Set())).toBe("kedi-mamasi");
    expect(customIconId("  Spor Salonu!! ", new Set())).toBe("spor-salonu");
    expect(customIconId("Şığüçöİ", new Set())).toBe("siguçoi".replace("ç", "c"));
    expect(customIconId("elektrik", new Set(["elektrik", "elektrik-2"]))).toBe("elektrik-3");
    expect(customIconId("!!!", new Set())).toBe("simge");
    expect(customIconId("a".repeat(80), new Set()).length).toBeLessThanOrEqual(40);
  });
});

describe("customIconSvg", () => {
  it("Returns sanitized SVG or null for missing or invalid entries", () => {
    setCustomIcons({
      ok: '<svg viewBox="0 0 24 24"><path d="M4 12h16" onclick="x()"/><script>alert(1)</script></svg>',
      bad: "<svg></svg>",
    });
    expect(customIconIds()).toEqual(["ok", "bad"]);
    const svg = customIconSvg("@ok")!;
    expect(svg).toContain('<path d="M4 12h16"/>');
    expect(svg).not.toMatch(/script|onclick/);
    expect(customIconSvg("@bad")).toBeNull();
    expect(customIconSvg("@yok")).toBeNull();
    expect(customIconSvg("groceries")).toBeNull();
    setCustomIcons(undefined);
  });
});
