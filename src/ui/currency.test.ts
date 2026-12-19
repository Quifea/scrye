import { readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { MemoryAdapter, ScryeStore } from "@/storage";
import { exportCsvForExcel, exportJson, parseBankAmount } from "@/io";
import { initializeFolder } from "./firstRun";
import { money, moneyShort, setAmountsHidden } from "./model";
import { currencyAffixes, setCurrency } from "./currency";

afterEach(() => {
  setAmountsHidden(false);
  setCurrency("TRY");
});

it.each([
  ["TRY", "1.234,56 ₺", "₺1,234.56"],
  ["USD", "$1.234,56", "$1,234.56"],
  ["EUR", "€1.234,56", "€1,234.56"],
  ["GBP", "£1.234,56", "£1,234.56"],
  ["CHF", "CHF\u00a01.234,56", "CHF\u00a01,234.56"],
] as const)("Uses consistent symbols for %s in all amount formats", (code, tr, en) => {
  setCurrency(code);
  for (const lang of ["tr", "en"] as const) {
    const full = lang === "tr" ? tr : en;
    expect(money(-123456, { lang })).toBe("−" + full);
    const { prefix, suffix } = currencyAffixes(code, lang);
    expect(moneyShort(123456, lang)).toBe(prefix + (lang === "tr" ? "1.235" : "1,235") + suffix);
    expect(full).toBe(prefix + (lang === "tr" ? "1.234,56" : "1,234.56") + suffix);
  }
});

it("Shows only the mask and folder currency symbol in privacy mode", () => {
  setCurrency("USD");
  setAmountsHidden(true);
  expect(money(3456)).toBe("$••••");
  expect(moneyShort(3456, "en")).toBe("$••••");
});

it("Reads an unlisted three-letter code and formats it to two decimal places", async () => {
  const data = await new ScryeStore(
    new MemoryAdapter({ "scrye.yaml": "version: 1\nlanguage: en\ncurrency: ZZZ\n" }),
  ).load();
  expect(data.issues).toEqual([]);
  expect(money(50, { currency: data.config.currency, lang: "en" })).toBe("ZZZ\u00a00.50");
});

it.each([
  ["tr", "TRY"],
  ["en", "USD"],
] as const)("Defaults to the folder language's currency for %s", async (lang, code) => {
  const store = new ScryeStore(new MemoryAdapter());
  await initializeFolder(store, lang, "", 100, "2026-12-11");
  expect((await store.load()).config.currency).toBe(code);
});

it("Saves the setup currency and preserves amounts when the currency changes", async () => {
  const adapter = new MemoryAdapter();
  const store = new ScryeStore(adapter);
  await initializeFolder(store, "tr", "Ada", 12345, "2026-12-11", "EUR");
  expect(await adapter.read("scrye.yaml")).toContain("para_birimi: EUR");
  await store.saveConfig({ ...store.current.config, variableBudget: 20000 });
  await store.saveTransaction({ id: "tx", kind: "income", date: "2026-12-11", amount: 5678 });
  const before = await store.load();
  await store.saveConfig({ ...before.config, currency: "CHF" });
  const after = await store.load();
  expect(after).toEqual({ ...before, config: { ...before.config, currency: "CHF" } });
  expect(JSON.parse(exportJson(after)).config.currency).toBe("CHF");
  expect(exportCsvForExcel(after)).toContain(";Tutar (CHF);");
  expect(exportCsvForExcel(after)).toContain(";56,78;");
});

it("Recognizes the folder currency code and narrow symbol in bank amounts", () => {
  expect(parseBankAmount("PLN 23,40", ",", "PLN")).toBe(2340);
  expect(parseBankAmount("23,40 zł", ",", "PLN")).toBe(2340);
  expect(parseBankAmount("kr -10.00", ".", "SEK")).toBe(-1000);
});

it("Keeps the lira symbol out of translation strings", () => {
  for (const lang of ["tr", "en"])
    expect(readFileSync("src/i18n/" + lang + ".ts", "utf8")).not.toContain("₺");
});
