import { describe, expect, it } from "vitest";
import type { Kurus } from "@/core";
import type { RuleItem, ScryeData, Transaction } from "@/storage";
import { forecastIsEmpty, ledgerIsEmpty, recurringIsEmpty, suggestIncome } from "./firstRun";
import { buildForecast } from "./model";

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

describe("boş durumlar", () => {
  it("Defter yalnız ne işlem ne kalem varken boş sayılır", () => {
    expect(ledgerIsEmpty(makeData())).toBe(true);
    expect(ledgerIsEmpty(makeData({ transactions: [coffee] }))).toBe(false);
    // Kalem varsa ay tablosu bekleyenleri gösterir; yönlendirme değil tablo.
    expect(ledgerIsEmpty(makeData({ items: [rent] }))).toBe(false);
  });

  it("kalem yokken tahmin boştur; bakiye tek başına tahmin değildir", () => {
    expect(forecastIsEmpty(buildForecast(makeData(), TODAY, 60))).toBe(true);
    // Geçmiş harcama da geleceği değiştirmez.
    expect(forecastIsEmpty(buildForecast(makeData({ transactions: [coffee] }), TODAY, 60))).toBe(
      true,
    );
  });

  it("kalem ya da değişken bütçe tahmini anlamlı kılar", () => {
    expect(forecastIsEmpty(buildForecast(makeData({ items: [rent] }), TODAY, 60))).toBe(false);
    expect(forecastIsEmpty(buildForecast(makeData({ budget: 900_000 }), TODAY, 60))).toBe(false);
  });

  it("Düzenli: kalem de kartla taksitli alım da yoksa boş", () => {
    expect(recurringIsEmpty(0, 0)).toBe(true);
    expect(recurringIsEmpty(1, 0)).toBe(false);
    expect(recurringIsEmpty(0, 1)).toBe(false);
  });

  it("maaş önerisi yalnız hiç gelir kalemi yokken", () => {
    expect(suggestIncome(makeData())).toBe(true);
    expect(suggestIncome(makeData({ items: [rent] }))).toBe(true);
    expect(suggestIncome(makeData({ items: [rent, salary] }))).toBe(false);
  });
});
