import { describe, expect, it } from "vitest";
import {
  DEFAULT_TRANSITION,
  DURATIONS,
  EFFECTS,
  gradientLength,
  parseTransition,
  resolveEffect,
  svgUrl,
  transitionPlan,
  TRANSITIONS,
  WAVE_STRIP,
  waveMaskSvg,
  wipeAngle,
} from "./themeTransition";

const px = (v: string | undefined) => Number(v?.replace(/px$/, ""));

describe("Theme transition selection", () => {
  it("Defaults to Circle and falls back to it for unknown values", () => {
    expect(DEFAULT_TRANSITION).toBe("daire");
    expect(parseTransition(null)).toBe("daire");
    expect(parseTransition("kaydir")).toBe("daire");
    expect(parseTransition(3)).toBe("daire");
    for (const tr of TRANSITIONS) expect(parseTransition(tr)).toBe(tr);
  });

  it("Switches instantly for reduced motion or the None effect", () => {
    expect(resolveEffect("yok", false)).toBeNull();
    for (const tr of TRANSITIONS) expect(resolveEffect(tr, true)).toBeNull();
  });

  it("Keeps an explicitly chosen animation", () => {
    for (const e of EFFECTS) expect(resolveEffect(e, false, () => 0.99, e)).toBe(e);
  });

  it("Chooses among four effects without repeating the previous one", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const r = i / 20;
      const e = resolveEffect("rastgele", false, () => r, "dalga");
      expect(e).not.toBe("dalga");
      expect(EFFECTS).toContain(e);
      seen.add(e ?? "");
    }
    expect([...seen].sort()).toEqual(["daire", "merkez", "silme"]);
    // All four effects are eligible without a previous one, including at the random endpoints.
    expect(resolveEffect("rastgele", false, () => 0)).toBe("daire");
    expect(resolveEffect("rastgele", false, () => 0.9999)).toBe("merkez");
    expect(resolveEffect("rastgele", false, () => 1)).toBe("merkez");
  });
});

describe("Theme transition geometry", () => {
  it("Matches the CSS gradient line length", () => {
    expect(gradientLength(90, 300, 200)).toBe(300);
    expect(gradientLength(180, 300, 200)).toBe(200);
    expect(gradientLength(45, 100, 100)).toBe(Math.ceil(100 * Math.SQRT2));
  });

  it("Starts the angled wipe on the clicked side", () => {
    expect(wipeAngle({ x: 50, y: 10 }, 1000)).toBeGreaterThan(90);
    expect(wipeAngle({ x: 50, y: 10 }, 1000)).toBeLessThan(120);
    expect(wipeAngle({ x: 950, y: 10 }, 1000)).toBeGreaterThan(240);
    expect(wipeAngle({ x: 950, y: 10 }, 1000)).toBeLessThan(270);
  });

  it("Covers the viewport including the soft edge at the end of every effect", () => {
    const w = 1280;
    const h = 800;
    const corner = { x: w - 40, y: 32 };
    const daire = transitionPlan("daire", corner, w, h);
    expect(px(daire.vars["--tema-r"]) - 70).toBeGreaterThanOrEqual(Math.hypot(w - 40, h - 32));
    expect(daire.vars["--tema-x"]).toBe("1240px");
    expect(daire.vars["--tema-y"]).toBe("32px");

    const merkez = transitionPlan("merkez", corner, w, h);
    expect(px(merkez.vars["--tema-r"]) - 70).toBeGreaterThanOrEqual((w / 2) * Math.SQRT2);

    const silme = transitionPlan("silme", corner, w, h);
    const aci = Number(silme.vars["--tema-aci"]?.replace(/deg$/, ""));
    expect(px(silme.vars["--tema-r"]) - 70).toBeGreaterThanOrEqual(gradientLength(aci, w, h));

    const dalga = transitionPlan("dalga", corner, w, h);
    expect(px(dalga.vars["--tema-r"]) - WAVE_STRIP).toBeGreaterThanOrEqual(w);
  });

  it("Sets the duration and direction variables", () => {
    for (const e of EFFECTS) {
      const p = transitionPlan(e, { x: 10, y: 10 }, 800, 600);
      expect(p.effect).toBe(e);
      expect(p.vars["--tema-sure"]).toBe(`${DURATIONS[e]}ms`);
      expect(p.dir).toBe("sag");
    }
    expect(transitionPlan("dalga", { x: 790, y: 10 }, 800, 600).dir).toBe("sol");
  });

  it("Produces a valid, seamless SVG wave with mirrored directions", () => {
    const sag = waveMaskSvg("sag");
    const sol = waveMaskSvg("sol");
    expect(sag).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="160" height="240">/);
    expect(sag).toContain("feGaussianBlur");
    expect(sag).not.toBe(sol);
    // Extend the shape one wavelength past both edges to preserve blur at the seam.
    expect(sag).toContain("M-40 -240L");
    expect(sol).toContain("M200 -240L");
    const url = svgUrl(sag);
    expect(url.startsWith('url("data:image/svg+xml,%3Csvg')).toBe(true);
    // Encode quotes, angle brackets, and hashes for CSS url() and SVG.
    expect(url.slice(5, -2)).not.toMatch(/[<>"#]/);
    expect(transitionPlan("dalga", { x: 1, y: 1 }, 800, 600).vars["--tema-dalga-img"]).toBe(url);
  });
});
