import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScryeData } from "@/storage";
import { dateLocative, monthLocative, monthPhrase, planActualNotes } from "@/ui/dashboard";
import { categoryLabel, UNCATEGORIZED } from "@/ui/ledger";
import {
  amountInput,
  categoriesOf,
  dayMonthWeekday,
  daySuffix,
  describeRule,
  fullDate,
  groupCategory,
  money,
  moneyBare,
  moneyShort,
  monthTitle,
  normalizeAmount,
  parseAmount,
} from "@/ui/model";
import { en } from "./en";
import { applyFolderLang, detectLang, getLang, initLang, LANG_KEY, setLang, t } from "./index";
import { tr } from "./tr";

/** Enumerates nested dictionary keys with arrays and functions as leaves. */
function keys(o: object, prefix = ""): string[] {
  return Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === "object" && !Array.isArray(v) ? keys(v, `${prefix}${k}.`) : [prefix + k],
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  setLang("tr");
});

describe("dictionary", () => {
  it("has matching keys in both dictionaries at runtime", () => {
    expect(keys(en).sort()).toEqual(keys(tr).sort());
  });

  it("includes full month and weekday arrays", () => {
    for (const d of [tr, en]) {
      expect(d.date.months).toHaveLength(12);
      expect(d.date.weekdaysShort).toHaveLength(7);
      expect(d.date.weekdaysLong).toHaveLength(7);
      expect(d.categories.defaults).toHaveLength(14);
    }
  });
});

describe("language selection", () => {
  it("defaults to English on a fresh install without a valid preference", () => {
    vi.stubGlobal("navigator", { language: "tr-TR" });
    expect(initLang()).toBe("en");
    expect(detectLang("de")).toBe("en");
    expect(detectLang(null, "en")).toBe("en");
  });

  it("prefers the saved language over the folder language", () => {
    expect(detectLang("en", "tr")).toBe("en");
    expect(detectLang("tr", "en")).toBe("tr");
    expect(detectLang("tr")).toBe("tr");
  });

  it("uses Turkish for an existing Turkish folder and persists a later language choice", () => {
    const saved = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => saved.get(key) ?? null,
        setItem: (key: string, value: string) => saved.set(key, value),
      },
    });
    initLang();
    applyFolderLang("tr");
    expect(getLang()).toBe("tr");
    expect(saved.has(LANG_KEY)).toBe(false);
    setLang("en");
    expect(initLang()).toBe("en");
    applyFolderLang("tr");
    expect(getLang()).toBe("en");
    setLang("tr");
    expect(initLang()).toBe("tr");
    applyFolderLang("en");
    expect(getLang()).toBe("tr");
  });

  it("uses the language set by setLang as the default for formatters", () => {
    setLang("tr");
    expect(moneyShort(150_000)).toBe("1.500 ₺");
    setLang("en");
    expect(getLang()).toBe("en");
    expect(t().shell.pages.ledger).toBe("Ledger");
    expect(moneyShort(150_000)).toBe("₺1,500");
  });
});

describe("English text", () => {
  it("formats amounts with a leading symbol, grouped thousands, and a minus sign", () => {
    expect(money(-13_923_5, { lang: "en" })).toBe("−₺1,392.35");
    expect(money(3_000_000, { signed: true, lang: "en" })).toBe("+₺30,000.00");
    expect(money(1_500_000, { lang: "en" })).toBe("₺15,000.00");
    expect(moneyShort(1_752_194, "en")).toBe("₺17,522");
    expect(moneyShort(-8_513, "en")).toBe("−₺85");
    expect(moneyBare(-1_752_194, "en")).toBe("17,522");
    expect(moneyBare(-1_752_194, "tr")).toBe("17.522");
  });

  it("accepts grouped and ungrouped English amounts and rejects Turkish notation", () => {
    expect(normalizeAmount("1,234.56", "en")).toBe("1234.56");
    expect(normalizeAmount("₺ 12,500", "en")).toBe("12500");
    expect(parseAmount("1,234.56", "en")).toBe(123_456);
    expect(parseAmount("1234.56", "en")).toBe(123_456);
    expect(parseAmount("1,250,000", "en")).toBe(125_000_000);
    expect(parseAmount("85", "en")).toBe(8_500);
    expect(parseAmount("1.250,50", "en")).toBeNull();
    expect(parseAmount("1,25", "en")).toBeNull();
    expect(parseAmount("1.500", "en")).toBeNull();
    expect(amountInput(125_050, "en")).toBe("1250.50");
    expect(parseAmount(amountInput(125_005, "en"), "en")).toBe(125_005);
    expect(parseAmount("1.250,50", "tr")).toBe(125_050);
  });

  it("formats dates and month headings", () => {
    expect(dayMonthWeekday("2026-12-14", "en")).toBe("14 December, Monday");
    expect(fullDate("2026-12-11", "en")).toBe("11 December 2026, Friday");
    expect(monthTitle("2027-02", "en")).toBe("February 2027");
  });

  it("formats ordinals", () => {
    const want: Record<number, string> = {
      1: "1st",
      2: "2nd",
      3: "3rd",
      4: "4th",
      11: "11th",
      12: "12th",
      13: "13th",
      21: "21st",
      22: "22nd",
      23: "23rd",
      31: "31st",
    };
    for (const [n, text] of Object.entries(want)) expect(daySuffix(Number(n), "en")).toBe(text);
  });

  it("formats rule summaries", () => {
    const d = (rule: Parameters<typeof describeRule>[0]) => describeRule(rule, "en");
    expect(d({ freq: "monthly", start: "2026-01-01", monthDays: [1] })).toBe(
      "Every month on the 1st",
    );
    expect(d({ freq: "monthly", start: "2026-01-31", monthDays: [15, "last"] })).toBe(
      "Every month on the 15th and last day",
    );
    expect(d({ freq: "weekly", start: "2026-01-01", weekdays: [1, 4] })).toBe(
      "Every Monday and Thursday",
    );
    expect(d({ freq: "weekly", start: "2026-01-05", interval: 2 })).toBe("Every 2 weeks on Monday");
    expect(d({ freq: "monthly", start: "2026-10-20", count: 6 })).toBe(
      "Every month on the 20th, 6 times",
    );
    expect(d({ freq: "once", start: "2026-12-24" })).toBe("Once, 24 December 2026");
    expect(d({ freq: "yearly", start: "2026-03-08", end: "2030-03-08" })).toBe(
      "Every year on 8 March, until 8 March 2030",
    );
  });

  it("uses on and in for dates", () => {
    expect(dateLocative("2026-12-28", "en")).toBe("on 28 December");
    expect(monthLocative("2027-04", "en")).toBe("in April");
    expect(monthPhrase("2026-12", "2026-12-12", "en")).toBe("This month");
    expect(monthPhrase("2027-01", "2026-12-12", "en")).toBe("In January");
    // Turkish uses its own date suffixes.
    expect(dateLocative("2027-09-03", "tr")).toBe("3 Eylül'de");
  });

  it("formats monthly card notes", () => {
    const pa = (inc: [number, number], exp: [number, number]) => ({
      month: "2026-12",
      income: { planned: inc[0], actual: inc[1] },
      expense: { planned: exp[0], paid: exp[1] },
      variable: { budget: 0, spent: 0 },
      closing: null,
    });
    expect(planActualNotes(pa([300_000, 100_000], [100_000, 40_000]), "current", "en")).toEqual({
      income: "₺1,000 received, ₺2,000 expected",
      expense: "₺400 paid, ₺600 to go",
    });
    expect(planActualNotes(pa([0, 0], [0, 0]), "future", "en")).toEqual({
      income: "no planned income",
      expense: "no planned expenses",
    });
  });

  it("localizes category names and suggests types from either language", () => {
    const data = { config: {}, items: [], transactions: [] } as unknown as ScryeData;
    expect(categoriesOf(data, "en")).toContain("Groceries");
    expect(categoriesOf(data, "tr")).toContain("Market");
    expect(groupCategory("bill", ["Home", "Bills"], "en")).toBe("Bills");
    // English UI suggestions still recognize Turkish category names.
    expect(groupCategory("subscription", ["Ev", "Abonelik"], "en")).toBe("Abonelik");
    expect(groupCategory("installment", ["Home"], "en")).toBe("Installments");
    expect(categoryLabel(UNCATEGORIZED, "en")).toBe("Uncategorised");
    expect(categoryLabel(UNCATEGORIZED, "tr")).toBe("Kategorisiz");
    expect(categoryLabel("Market", "en")).toBe("Market");
  });

  it("handles singular and plural forms", () => {
    expect(en.transfer.files(1)).toBe("1 file");
    expect(en.transfer.files(3)).toBe("3 files");
    expect(en.upcoming.overdue(2, "Rent", "1, 2", "December")).toMatch(/^2 Rent payments not/);
    expect(tr.upcoming.overdue(2, "Kira", "1, 2", "Aralık")).toMatch(/^2 Kira ödemesi /);
  });
});
