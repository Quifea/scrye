import { describe, expect, it } from "vitest";
import {
  choices,
  CONFIG_FIELDS,
  FREQ_VALUES,
  GROUP_VALUES,
  lookupValue,
  normalizeWord,
  RULE_FIELDS,
  WEEKEND_VALUES,
} from "./vocabulary";

describe("vocabulary", () => {
  it("accepts Turkish characters and uppercase spellings", () => {
    expect(normalizeWord("  Aylık ")).toBe("aylik");
    expect(normalizeWord("Hayır")).toBe("hayir");
    expect(normalizeWord("SON GÜN")).toBe("son_gun");
    expect(lookupValue(FREQ_VALUES, "HAFTALIK")).toBe("weekly");
    expect(lookupValue(FREQ_VALUES, "monthly")).toBe("monthly");
    expect(lookupValue(WEEKEND_VALUES, "Önce")).toBe("before");
    expect(lookupValue(FREQ_VALUES, "günlük")).toBeNull();
  });

  it("supports item groups and budget fields in both languages", () => {
    expect(lookupValue(GROUP_VALUES, "Abonelik")).toBe("subscription");
    expect(lookupValue(GROUP_VALUES, "FATURA")).toBe("bill");
    expect(lookupValue(GROUP_VALUES, "taksit")).toBe("installment");
    expect(lookupValue(GROUP_VALUES, "Installment")).toBe("installment");
    expect(lookupValue(GROUP_VALUES, "kira")).toBeNull();
    expect(choices(GROUP_VALUES, "tr")).toBe("abonelik, fatura, taksit");
    expect(RULE_FIELDS.group).toEqual({ tr: "grup", en: "group" });
    expect(CONFIG_FIELDS.budgets).toEqual({ tr: "butceler", en: "budgets" });
  });

  it("lists options in the requested language", () => {
    expect(choices(WEEKEND_VALUES, "tr")).toBe("yok, once, sonra");
    expect(choices(WEEKEND_VALUES, "en")).toBe("none, before, after");
  });
});
