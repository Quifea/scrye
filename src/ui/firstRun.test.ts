import { describe, expect, it } from "vitest";
import type { Kurus } from "@/core";
import {
  MemoryAdapter,
  ScryeStore,
  type RuleItem,
  type ScryeData,
  type Transaction,
} from "@/storage";
import {
  forecastIsEmpty,
  initializeFolder,
  ledgerIsEmpty,
  recurringIsEmpty,
  suggestIncome,
} from "./firstRun";
import { buildForecast, categoriesOf } from "./model";

const TODAY = "2026-12-12";

function makeData(
  opts: { items?: RuleItem[]; transactions?: Transaction[]; budget?: Kurus } = {},
): ScryeData {
  return {
    initialized: true,
    config: { version: 1, lang: "tr", currency: "TRY", variableBudget: opts.budget },
    accounts: [{ id: "ana-hesap", name: "Ana hesap", type: "bank", openingBalance: 1_250_000 }],
    items: opts.items ?? [],
    transactions: opts.transactions ?? [],
    issues: [],
    brokenFiles: [],
    skippedFiles: [],
    readOnly: false,
    needsMigration: false,
  };
}

const rent: RuleItem = {
  id: "kira",
  name: "Kira",
  kind: "expense",
  amount: 1_500_000,
  note: "",
  rule: { freq: "monthly", start: "2026-01-05", monthDays: [5] },
};
const salary: RuleItem = { ...rent, id: "maas", name: "Maaş", kind: "income" };
const coffee: Transaction = {
  id: "2026-12-10-1",
  date: "2026-12-10",
  kind: "expense",
  amount: 8_500,
};

describe("First-run setup", () => {
  it.each([
    ["en", "language: en", "accounts.yaml", "Main account", "Groceries", "rules", "transactions"],
    ["tr", "dil: tr", "hesaplar.yaml", "Ana hesap", "Market", "kurallar", "islemler"],
  ] as const)(
    "Uses the UI language for new folders (%s)",
    async (lang, key, accounts, name, category, rules, transactions) => {
      const adapter = new MemoryAdapter();
      const store = new ScryeStore(adapter);
      await initializeFolder(store, lang, "Ada", 125_000, TODAY);
      expect(await adapter.read("scrye.yaml")).toContain(key);
      expect(await adapter.read(accounts)).toContain(name);
      expect(categoriesOf(store.current)).toContain(category);
      await store.saveItem(rent);
      await store.saveTransaction(coffee);
      expect(await adapter.list()).toContain(`${rules}/kira.md`);
      expect(await adapter.list()).toContain(`${transactions}/2026/2026-12.csv`);
      expect(store.current.issues).toEqual([]);
    },
  );

  it("Skips English setup in an existing Turkish folder", async () => {
    const adapter = new MemoryAdapter({ "scrye.yaml": "surum: 1\ndil: tr\n" });
    await expect(initializeFolder(new ScryeStore(adapter), "en", "", 0, TODAY)).rejects.toThrow();
    expect(adapter.writes).toBe(0);
  });
});

describe("Empty states", () => {
  it("Treats the Ledger as empty only without transactions or recurring items", () => {
    expect(ledgerIsEmpty(makeData())).toBe(true);
    expect(ledgerIsEmpty(makeData({ transactions: [coffee] }))).toBe(false);
    // A recurring item gives the monthly table something to show.
    expect(ledgerIsEmpty(makeData({ items: [rent] }))).toBe(false);
  });

  it("Treats a balance alone as an empty forecast", () => {
    expect(forecastIsEmpty(buildForecast(makeData(), TODAY, 60))).toBe(true);
    // Past spending alone also leaves the forecast empty.
    expect(forecastIsEmpty(buildForecast(makeData({ transactions: [coffee] }), TODAY, 60))).toBe(
      true,
    );
  });

  it("Treats a recurring item or variable budget as a meaningful forecast", () => {
    expect(forecastIsEmpty(buildForecast(makeData({ items: [rent] }), TODAY, 60))).toBe(false);
    expect(forecastIsEmpty(buildForecast(makeData({ budget: 900_000 }), TODAY, 60))).toBe(false);
  });

  it("Treats the recurring page as empty without items or card installments", () => {
    expect(recurringIsEmpty(0, 0)).toBe(true);
    expect(recurringIsEmpty(1, 0)).toBe(false);
    expect(recurringIsEmpty(0, 1)).toBe(false);
  });

  it("Suggests adding a salary only when there is no recurring income", () => {
    expect(suggestIncome(makeData())).toBe(true);
    expect(suggestIncome(makeData({ items: [rent] }))).toBe(true);
    expect(suggestIncome(makeData({ items: [rent, salary] }))).toBe(false);
  });
});
