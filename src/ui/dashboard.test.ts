import { describe, expect, it } from "vitest";
import { addDays, type Forecast, type Kurus } from "@/core";
import type { RuleItem, ScryeData, Transaction } from "@/storage";
import {
  categoryBreakdown,
  dateLocative,
  horizonSummary,
  monthEstimate,
  monthLocative,
  monthPhrase,
  monthPlanActual,
  monthTense,
  planActualNotes,
  type MonthPlanActual,
} from "./dashboard";
import { monthLedger } from "./ledger";
import { buildForecast } from "./model";

const TODAY = "2026-12-12";

function makeData(opts: {
  items?: RuleItem[];
  transactions?: Transaction[];
  budget?: Kurus;
  opening?: Kurus;
}): ScryeData {
  return {
    initialized: true,
    config: { version: 1, lang: "tr", currency: "TRY", variableBudget: opts.budget },
    accounts: [{ id: "nakit", name: "Nakit", type: "cash", openingBalance: opts.opening ?? 0 }],
    items: opts.items ?? [],
    transactions: opts.transactions ?? [],
    issues: [],
    brokenFiles: [],
    skippedFiles: [],
    readOnly: false,
    needsMigration: false,
  };
}

function monthly(
  id: string,
  kind: "income" | "expense",
  amount: Kurus,
  day: number,
  extra: Partial<RuleItem> & { exceptions?: RuleItem["rule"]["exceptions"] } = {},
): RuleItem {
  const { exceptions, ...rest } = extra;
  return {
    id,
    name: id,
    kind,
    amount,
    note: "",
    rule: {
      freq: "monthly",
      start: `2026-01-${String(day).padStart(2, "0")}`,
      monthDays: [day],
      exceptions,
    },
    ...rest,
  };
}

let txSeq = 0;
function tx(
  date: string,
  kind: "income" | "expense",
  amount: Kurus,
  extra: Partial<Transaction> = {},
) {
  return { id: `t-${++txSeq}`, date, kind, amount, ...extra } satisfies Transaction;
}

describe("monthPlanActual", () => {
  const data = makeData({
    opening: 2_000_000,
    budget: 100_000,
    items: [
      monthly("kira", "expense", 1_500_000, 1, { category: "Ev" }),
      monthly("fatura", "expense", 50_000, 20, { category: "Fatura" }),
      monthly("maas", "income", 3_000_000, 15),
    ],
    transactions: [
      tx("2026-12-01", "expense", 1_500_000, { itemId: "kira", planned: "2026-12-01" }),
      tx("2026-12-02", "income", 10_000),
      tx("2026-12-05", "expense", 20_000, { category: "Market" }),
      tx("2026-12-20", "expense", 999),
      tx("2026-11-30", "expense", 7_000),
    ],
  });

  it("Separates paid items, unpaid items, and variable spending", () => {
    const f = buildForecast(data, TODAY, 60);
    const r = monthPlanActual(data, f, "2026-12", TODAY);
    expect(r).toEqual({
      month: "2026-12",
      income: { planned: 3_000_000, actual: 10_000 },
      expense: { planned: 1_550_000, paid: 1_500_000 },
      variable: { budget: 100_000, spent: 20_000 },
      closing: f.months.find((m) => m.month === "2026-12")?.closing,
    });
    expect(r.closing).not.toBeNull();
    expect(monthPlanActual(data, f, "2027-06", TODAY).closing).toBeNull();
  });

  it("Includes changed amounts, skipped dates, and rescheduled dates in the plan", () => {
    const d = makeData({
      items: [
        monthly("abonelik", "expense", 10_000, 10, {
          exceptions: [{ date: "2026-12-10", amount: 25_000 }],
        }),
        monthly("spor", "expense", 40_000, 5, { exceptions: [{ date: "2026-12-05", skip: true }] }),
        monthly("ek", "income", 5_000, 28, {
          exceptions: [{ date: "2026-11-28", moveTo: "2026-12-02" }],
        }),
      ],
    });
    const f = buildForecast(d, TODAY, 30);
    const dec = monthPlanActual(d, f, "2026-12", TODAY);
    expect(dec.expense.planned).toBe(25_000);
    expect(dec.income.planned).toBe(10_000); // Rescheduled November 28 occurrence plus December 28.
    const nov = monthPlanActual(d, f, "2026-11", TODAY);
    expect(nov.expense.planned).toBe(50_000);
    expect(nov.income.planned).toBe(0);
    expect(nov.closing).toBeNull();
  });
});

describe("monthEstimate", () => {
  const items = [
    monthly("maas", "income", 3_000_000, 15),
    monthly("kira", "expense", 1_000_000, 1),
  ];
  const history = [
    tx("2026-09-01", "expense", 30_000),
    tx("2026-10-15", "expense", 60_000),
    tx("2026-10-16", "expense", 500_000, { itemId: "kira", planned: "2026-10-01" }),
    tx("2026-11-03", "expense", 10_001),
    tx("2026-12-03", "expense", 20_000),
  ];

  it("Uses a three-month average and reconciles the closing balance with the forecast", () => {
    const data = makeData({ items, transactions: history, budget: 100_000, opening: 5_000_000 });
    const f = buildForecast(data, TODAY, 60);
    const jan = monthEstimate(data, f, "2027-01", TODAY);
    expect(jan).toMatchObject({
      month: "2027-01",
      income: 3_000_000,
      fixedExpense: 1_000_000,
      variable: 33_334,
      variableSource: "average",
      averageMonths: 3,
    });
    const fm = f.months.find((m) => m.month === "2027-01")!;
    expect(fm.variable).toBe(-100_000);
    expect(jan.closing).toBe(fm.closing + 100_000 - 33_334);
    // Both the forecast and the estimate subtract spending to date from this month's budget.
    const dec = monthEstimate(data, f, "2026-12", TODAY);
    const fd = f.months.find((m) => m.month === "2026-12")!;
    expect(dec.closing).toBe(fd.closing + 80_000 - (33_334 - 20_000));
    // The forecast ends before the last day of February.
    expect(monthEstimate(data, f, "2027-02", TODAY).closing).toBeNull();
  });

  it("Uses the budget with insufficient history and matches the forecast close", () => {
    const data = makeData({ items, transactions: history.slice(1), budget: 100_000 });
    const f = buildForecast(data, TODAY, 60);
    const jan = monthEstimate(data, f, "2027-01", TODAY);
    expect(jan.variableSource).toBe("budget");
    expect(jan.variable).toBe(100_000);
    expect(jan.averageMonths).toBe(0);
    expect(jan.closing).toBe(f.months.find((m) => m.month === "2027-01")!.closing);
  });

  it("Uses no estimate when both history and budget are missing", () => {
    const data = makeData({ items });
    const f = buildForecast(data, TODAY, 60);
    const jan = monthEstimate(data, f, "2027-01", TODAY);
    expect(jan).toMatchObject({ variable: 0, variableSource: "none", averageMonths: 0 });
    expect(jan.closing).toBe(f.months.find((m) => m.month === "2027-01")!.closing);
  });
});

describe("categoryBreakdown", () => {
  const data = makeData({
    budget: 300_000,
    opening: 10_000_000,
    items: [
      monthly("kira", "expense", 1_000_000, 1, { category: "Ev" }),
      monthly("aidat", "expense", 200_000, 20, { category: "ev" }),
      monthly("fatura", "expense", 70_000, 3, { category: "Fatura" }),
      monthly("maas", "income", 3_000_000, 15, { category: "Maaş" }),
    ],
    transactions: [
      tx("2026-12-03", "expense", 70_000, { itemId: "fatura", planned: "2026-12-03" }),
      tx("2026-12-04", "expense", 30_000, { category: "Market" }),
      tx("2026-12-06", "expense", 20_000, { category: "market" }),
      tx("2026-12-07", "expense", 40_000, { category: "Ulaşım" }),
      tx("2026-12-08", "expense", 5_000, { category: "Sağlık" }),
      tx("2026-12-09", "expense", 1_000),
      tx("2026-12-10", "income", 9_000, { category: "Market" }),
      tx("2026-12-25", "expense", 8_888, { category: "Market" }),
    ],
  });
  const f = buildForecast(data, TODAY, 60);

  it("Groups categories case-insensitively and includes overdue expenses", () => {
    expect(f.overdue.map((e) => e.itemId)).toEqual(["kira"]);
    expect(categoryBreakdown(data, f, "2026-12", TODAY, 10)).toEqual([
      { category: "Ev", paid: 0, planned: 1_200_000 },
      { category: "Fatura", paid: 70_000, planned: 0 },
      { category: "Market", paid: 50_000, planned: 8_888 }, // Future transaction on December 25.
      { category: "Ulaşım", paid: 40_000, planned: 0 },
      { category: "Sağlık", paid: 5_000, planned: 0 },
      { category: "Diğer", paid: 1_000, planned: 0 },
    ]);
  });

  it("Rolls excess categories into Other", () => {
    expect(categoryBreakdown(data, f, "2026-12", TODAY, 3)).toEqual([
      { category: "Ev", paid: 0, planned: 1_200_000 },
      { category: "Fatura", paid: 70_000, planned: 0 },
      { category: "Diğer", paid: 96_000, planned: 8_888 },
    ]);
  });

  it("Allocates card installments by month without counting the statement twice", () => {
    const withCard = {
      ...data,
      accounts: [
        ...data.accounts,
        { id: "kk", name: "Kart", type: "card" as const, statementDay: 10, dueDay: 20 },
      ],
      transactions: [
        ...data.transactions,
        tx("2026-12-05", "expense", 600_000, {
          category: "Elektronik",
          accountId: "kk",
          installments: 6,
        }),
      ],
    };
    const fc = buildForecast(withCard, TODAY, 60);
    const dec = categoryBreakdown(withCard, fc, "2026-12", TODAY, 10);
    expect(dec.find((r) => r.category === "Elektronik")).toEqual({
      category: "Elektronik",
      paid: 100_000,
      planned: 0,
    });
    expect(dec.some((r) => r.category === "Diğer" && r.planned > 0)).toBe(false);
    const jan = categoryBreakdown(withCard, fc, "2027-01", TODAY, 10);
    expect(jan.find((r) => r.category === "Elektronik")?.planned).toBe(100_000);
  });

  it("Includes only planned expenses for a future month", () => {
    expect(categoryBreakdown(data, f, "2027-01", TODAY)).toEqual([
      { category: "Ev", paid: 0, planned: 1_200_000 },
      { category: "Fatura", paid: 0, planned: 70_000 },
    ]);
  });
});

function fakeForecast(closings: Kurus[]): Forecast {
  const days = closings.map((closing, i) => ({
    date: addDays(TODAY, i),
    opening: i === 0 ? 0 : (closings[i - 1] ?? 0),
    income: 0,
    expense: 0,
    variable: 0,
    closing,
    events: [],
  }));
  return {
    today: TODAY,
    days,
    overdue: [],
    firstNegativeDay: null,
    lowest: { date: TODAY, balance: 0 },
    months: [],
  };
}

describe("horizonSummary", () => {
  it("Finds two separate negative periods and the first recovery", () => {
    const f = fakeForecast([100, -5, -10, 20, 30, -1, 5]);
    expect(horizonSummary(f, 30)).toEqual({
      days: 7,
      firstNegative: "2026-12-13",
      recovery: "2026-12-15",
      negativeSpells: 2,
      worst: { date: "2026-12-14", balance: -10 },
    });
    expect(horizonSummary(f, 2)).toMatchObject({
      days: 2,
      firstNegative: "2026-12-13",
      recovery: null,
      negativeSpells: 1,
    });
  });

  it("Handles a window with no negative balance", () => {
    expect(horizonSummary(fakeForecast([5, 3, 8]), 3)).toEqual({
      days: 3,
      firstNegative: null,
      recovery: null,
      negativeSpells: 0,
      worst: { date: "2026-12-13", balance: 3 },
    });
  });
});

describe("dateLocative", () => {
  it("Chooses the locative suffix for each month name", () => {
    expect(dateLocative("2026-12-28")).toBe("28 Aralık'ta");
    expect(dateLocative("2027-01-01")).toBe("1 Ocak'ta");
    expect(dateLocative("2027-04-05")).toBe("5 Nisan'da");
    expect(dateLocative("2027-09-03")).toBe("3 Eylül'de");
    expect(dateLocative("2027-10-10")).toBe("10 Ekim'de");
    expect(dateLocative("2027-06-30")).toBe("30 Haziran'da");
    expect(dateLocative("2027-08-15")).toBe("15 Ağustos'ta");
  });
});

describe("Month wording", () => {
  it("Formats past, current, and future months with localized sentence starts", () => {
    expect(monthTense("2026-11", TODAY)).toBe("past");
    expect(monthTense("2026-12", TODAY)).toBe("current");
    expect(monthTense("2027-03", TODAY)).toBe("future");
    expect(monthPhrase("2026-12", TODAY)).toBe("Bu ay");
    expect(monthPhrase("2027-01", TODAY)).toBe("Ocak'ta");
    expect(monthPhrase("2026-09", TODAY)).toBe("Eylül'de");
    expect(monthLocative("2027-04")).toBe("Nisan'da");
  });

  const pa = (income: [number, number], expense: [number, number]): MonthPlanActual => ({
    month: "x",
    income: { planned: income[0], actual: income[1] },
    expense: { planned: expense[0], paid: expense[1] },
    variable: { budget: 0, spent: 0 },
    closing: null,
  });

  it('Uses actuals wording without "yet" for past months', () => {
    expect(planActualNotes(pa([300_000, 0], [100_000, 0]), "past")).toEqual({
      income: "gelmedi",
      expense: "0 ₺ ödendi, 1.000 ₺ ödenmedi",
    });
    expect(planActualNotes(pa([300_000, 100_000], [100_000, 100_000]), "past")).toEqual({
      income: "1.000 ₺ geldi, 2.000 ₺ gelmedi",
      expense: "hepsi ödendi",
    });
  });

  it("Uses pending wording this month and planned wording for future months", () => {
    expect(planActualNotes(pa([300_000, 0], [100_000, 40_000]), "current")).toEqual({
      income: "henüz gelmedi",
      expense: "400 ₺ ödendi, 600 ₺ kaldı",
    });
    expect(planActualNotes(pa([300_000, 0], [100_000, 0]), "future")).toEqual({
      income: "planlanan",
      expense: "planlanan",
    });
    expect(planActualNotes(pa([0, 0], [0, 0]), "future")).toEqual({
      income: "planlı gelir yok",
      expense: "planlı gider yok",
    });
  });
});

describe("Dashboard and Ledger agree on card occurrences", () => {
  const data: ScryeData = {
    ...makeData({
      opening: 10_000_000,
      items: [
        monthly("dizi", "expense", 15_000, 5, { category: "Abonelik", accountId: "kk" }),
        monthly("muzik", "expense", 6_000, 25, { category: "Abonelik", accountId: "kk" }),
        monthly("spor", "expense", 80_000, 9, { category: "Sağlık", accountId: "kk" }),
        monthly("kira", "expense", 1_000_000, 1, { category: "Ev" }),
        monthly("aidat", "expense", 200_000, 20, { category: "Ev" }),
        monthly("maas", "income", 3_000_000, 15, { category: "Maaş" }),
      ],
      transactions: [
        tx("2026-12-01", "expense", 1_000_000, { itemId: "kira", planned: "2026-12-01" }),
        tx("2026-12-04", "expense", 30_000, { category: "Market" }),
        tx("2026-12-06", "expense", 12_000, { category: "Market", accountId: "kk" }),
        // The manual gym payment replaces this month's automatic charge.
        tx("2026-12-09", "expense", 80_000, { itemId: "spor", planned: "2026-12-09" }),
        tx("2026-12-07", "expense", 300_000, {
          category: "Elektronik",
          accountId: "kk",
          installments: 3,
        }),
      ],
    }),
  };
  data.accounts = [
    ...data.accounts,
    { id: "kk", name: "Kart", type: "card", statementDay: 10, dueDay: 20 },
  ];
  const f = buildForecast(data, TODAY, 60);

  it("Counts due card occurrences as paid and future occurrences as planned", () => {
    const dec = categoryBreakdown(data, f, "2026-12", TODAY, 10);
    expect(dec.find((r) => r.category === "Abonelik")).toEqual({
      category: "Abonelik",
      paid: 15_000,
      planned: 6_000,
    });
    const pa = monthPlanActual(data, f, "2026-12", TODAY);
    // Rent plus the recorded gym payment and automatic streaming charge.
    expect(pa.expense.paid).toBe(1_000_000 + 80_000 + 15_000);
    expect(pa.expense.planned).toBe(1_000_000 + 200_000 + 15_000 + 6_000 + 80_000);
  });

  it.each(["2026-12", "2027-01"])(
    "%s: matches the Ledger's actual and planned totals by category",
    (ym) => {
      const dash = categoryBreakdown(data, f, ym, TODAY, 99);
      const ledger = monthLedger(data, ym, TODAY).expense.filter((r) => r.expected > 0);
      const asDash = (r: { category: string; actual: number; pending: number }) => ({
        category: r.category,
        paid: r.actual,
        planned: r.pending,
      });
      const byName = (a: { category: string }, b: { category: string }) =>
        a.category.localeCompare(b.category, "tr");
      expect([...dash].sort(byName)).toEqual(ledger.map(asDash).sort(byName));
    },
  );
});
