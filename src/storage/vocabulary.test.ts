import { describe, expect, it } from "vitest";
import { choices, FREQ_VALUES, lookupValue, normalizeWord, WEEKEND_VALUES } from "./vocabulary";

describe("vocabulary", () => {
  it("Türkçe harfleri ve büyük harfi tolere eder", () => {
    expect(normalizeWord("  Aylık ")).toBe("aylik");
    expect(normalizeWord("Hayır")).toBe("hayir");
    expect(normalizeWord("SON GÜN")).toBe("son_gun");
    expect(lookupValue(FREQ_VALUES, "HAFTALIK")).toBe("weekly");
    expect(lookupValue(FREQ_VALUES, "monthly")).toBe("monthly");
    expect(lookupValue(WEEKEND_VALUES, "Önce")).toBe("before");
    expect(lookupValue(FREQ_VALUES, "günlük")).toBeNull();
  });

  it("seçenek listesi dile göre", () => {
    expect(choices(WEEKEND_VALUES, "tr")).toBe("yok, once, sonra");
    expect(choices(WEEKEND_VALUES, "en")).toBe("none, before, after");
  });
});
