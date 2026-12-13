import { describe, expect, it } from "vitest";
import type { Kurus } from "@/core";
import type { Account, RuleItem, ScryeData, Transaction } from "@/storage";
import { monthLedger } from "./ledger";
import { balanceKpi, forecastDaysFor, monthKpis, percentOf } from "./ledgerKpis";
import { buildForecast, currentBalance } from "./model";

const TODAY = "2026-12-13";

const NAKIT: Account = { id: "nakit", name: "Nakit", type: "cash", openingBalance: 1_000_000 };

function makeData(items: RuleItem[], transactions: Transaction[]): ScryeData {
  return {
    initialized: true,
    config: { version: 1, lang: "tr", currency: "TRY" },
    accounts: [NAKIT],
    items,
    transactions,
    issues: [],
    brokenFiles: [],
    skippedFiles: [],
    readOnly: false,
    needsMigration: false,
  };
}

function monthly(id: string, kind: "income" | "expense", amount: Kurus, day: number): RuleItem {
  const dd = String(day).padStart(2, "0");
  return {
    id,
    name: id,
    kind,
    amount,
    note: "",
    rule: { freq: "monthly", start: `2026-01-${dd}`, monthDays: [day] },
  };
}

const items = [
  monthly("maas", "income", 3_000_000, 1),
  monthly("kira", "expense", 1_200_000, 5),
  monthly("fatura", "expense", 80_000, 20),
];
const transactions: Transaction[] = [
  {
    id: "m",
    date: "2026-12-01",
    kind: "income",
    amount: 3_000_000,
    itemId: "maas",
    planned: "2026-12-01",
  },
  {
    id: "k",
    date: "2026-12-05",
    kind: "expense",
    amount: 1_200_000,
    itemId: "kira",
    planned: "2026-12-05",
  },
  { id: "x", date: "2026-12-10", kind: "expense", amount: 300_000, category: "Market" },
  {
    id: "n",
    date: "2026-11-02",
    kind: "income",
    amount: 3_000_000,
    itemId: "maas",
    planned: "2026-11-01",
  },
];
const data = makeData(items, transactions);

describe("percentOf", () => {
  it("tam sayı, yarım yukarı; payda 0 ya da eksi ise null", () => {
    expect(percentOf(1_500_000, 3_000_000)).toBe(50);
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(1, 200)).toBe(1); // 0,5 → 1
    expect(percentOf(0, 100)).toBe(0);
    expect(percentOf(450, 300)).toBe(150);
    expect(percentOf(5, 0)).toBeNull();
  });
});

describe("monthKpis", () => {
  it("bu ay: gerçekleşen, kalan bekleyen; oran ve net", () => {
    const k = monthKpis(monthLedger(data, "2026-12", TODAY), "2026-12", TODAY);
    expect(k).toEqual({
      tense: "current",
      income: 3_000_000,
      incomeRest: 0,
      expense: 1_500_000,
      expenseRest: 80_000,
      net: 1_500_000,
      ratio: 50,
    });
  });

  it("kapanmış ay: gerçekleşen; kalan ödenmemiş planlı", () => {
    const k = monthKpis(monthLedger(data, "2026-11", TODAY), "2026-11", TODAY);
    expect(k).toMatchObject({
      tense: "past",
      income: 3_000_000,
      incomeRest: 0,
      expense: 0,
      expenseRest: 1_280_000, // kira ve fatura işaretlenmedi
      ratio: 0,
    });
  });

  it("gelecek ay: planlanan (ay toplamı); gelir yoksa oran null", () => {
    const k = monthKpis(monthLedger(data, "2027-01", TODAY), "2027-01", TODAY);
    expect(k).toMatchObject({
      tense: "future",
      income: 3_000_000,
      incomeRest: 0,
      expense: 1_280_000,
      expenseRest: 0,
      net: 1_720_000,
      ratio: 43,
    });
    const none = monthKpis(monthLedger(makeData([], []), "2027-01", TODAY), "2027-01", TODAY);
    expect(none.ratio).toBeNull();
  });
});

describe("balanceKpi", () => {
  it("bu ay: bugünkü bakiye ve tahminin ay sonu; kalan gün bugün hariç", () => {
    const forecast = buildForecast(data, TODAY, forecastDaysFor("2026-12", TODAY));
    const b = balanceKpi(data, forecast, "2026-12", TODAY);
    expect(b.main).toBe(currentBalance(data, TODAY));
    expect(b.main).toBe(1_000_000 + 3_000_000 + 3_000_000 - 1_200_000 - 300_000);
    expect(b.sub).toBe(forecast.days.find((d) => d.date === "2026-12-31")?.closing);
    expect(b.daysLeft).toBe(18);
  });

  it("kapanmış ay: ay sonu ve ay başı bakiyesi", () => {
    const b = balanceKpi(data, null, "2026-11", TODAY);
    expect(b).toEqual({
      tense: "past",
      main: 1_000_000 + 3_000_000,
      sub: 1_000_000,
      daysLeft: 0,
    });
  });

  it("gelecek ay: tahmindeki ay başı ve ay sonu; pencere dışında null", () => {
    const forecast = buildForecast(data, TODAY, forecastDaysFor("2027-02", TODAY));
    const b = balanceKpi(data, forecast, "2027-02", TODAY);
    expect(b.sub).toBe(forecast.days.find((d) => d.date === "2027-02-01")?.opening);
    expect(b.main).toBe(forecast.days.find((d) => d.date === "2027-02-28")?.closing);
    const short = buildForecast(data, TODAY, 30);
    expect(balanceKpi(data, short, "2027-02", TODAY)).toMatchObject({ main: null, sub: null });
  });

  it("forecastDaysFor: ayın son gününe kadar, en az 120 gün", () => {
    expect(forecastDaysFor("2026-12", TODAY)).toBe(120);
    expect(forecastDaysFor("2027-12", TODAY)).toBe(384);
    expect(forecastDaysFor("2026-01", TODAY)).toBe(120);
  });
});
