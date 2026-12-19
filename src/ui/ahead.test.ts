import { describe, expect, it } from "vitest";
import type { Kurus } from "@/core";
import type { Account, RuleItem, ScryeData, Transaction } from "@/storage";
import { addDays } from "@/core";
import { AHEAD_MONTHS, aheadHorizonDays, aheadMonths, aheadPeriods } from "./ahead";
import { buildForecast, currentBalance } from "./model";

const TODAY = "2026-12-18";
const NAKIT: Account = {
  id: "nakit",
  name: "Nakit",
  type: "cash",
  openingBalance: 1_000_000,
  openingDate: "2026-11-01",
};

function makeData(
  items: RuleItem[],
  transactions: Transaction[],
  accounts: Account[] = [NAKIT],
): ScryeData {
  return {
    initialized: true,
    config: { version: 1, lang: "tr", currency: "TRY" },
    accounts,
    items,
    transactions,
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
  extra: Partial<RuleItem> = {},
): RuleItem {
  const dd = String(day).padStart(2, "0");
  return {
    id,
    name: id,
    kind,
    amount,
    note: "",
    rule: { freq: "monthly", start: `2026-01-${dd}`, monthDays: [day] },
    ...extra,
  };
}

function summary(data: ScryeData, today = TODAY) {
  return aheadMonths(data, buildForecast(data, today, aheadHorizonDays(today)), today);
}

describe("aheadHorizonDays", () => {
  it("extends through the end of the month 11 months later", () => {
    // 348 days from 2026-12-18 through 2027-11-30.
    expect(aheadHorizonDays(TODAY)).toBe(348);
    expect(aheadHorizonDays("2027-01-01")).toBe(365);
  });
});

describe("aheadMonths", () => {
  const items = [monthly("maas", "income", 3_000_000, 1), monthly("kira", "expense", 1_200_000, 5)];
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
    { id: "h", date: "2026-12-10", kind: "expense", amount: 50_000, note: "market" },
  ];

  it("chains 12 monthly balances starting with the current month", () => {
    const s = summary(makeData(items, transactions));
    expect(s.months).toHaveLength(AHEAD_MONTHS);
    expect(s.months[0]!.month).toBe("2026-12");
    expect(s.months[0]!.current).toBe(true);
    expect(s.months[11]!.month).toBe("2027-11");
    for (let i = 0; i < s.months.length; i++) {
      const m = s.months[i]!;
      expect(m.net).toBe(m.income - m.expense);
      if (m.opening !== null) expect(m.opening + m.net).toBe(m.closing);
      if (i > 0) expect(m.opening).toBe(s.months[i - 1]!.closing);
    }
  });

  it("combines actuals with the remaining forecast for the current month", () => {
    const data = makeData(items, transactions);
    const m = summary(data).months[0]!;
    // With no November transactions, its closing balance becomes the opening balance.
    expect(m.opening).toBe(currentBalance(data, "2026-11-30"));
    expect(m.income).toBe(3_000_000);
    // Actuals cover rent and groceries. Check for overdue items from the start of this month.
    expect(m.expense).toBe(1_200_000 + 50_000);
    expect(m.closing).toBe(1_000_000 + 3_000_000 - 1_250_000);
  });

  it("uses planned amounts for future months", () => {
    const m = summary(makeData(items, transactions)).months[1]!;
    expect(m.month).toBe("2027-01");
    expect(m.income).toBe(3_000_000);
    expect(m.expense).toBe(1_200_000);
    expect(m.net).toBe(1_800_000);
  });

  it("finds the first negative month and the first negative day", () => {
    const tight = [
      monthly("maas", "income", 1_000_000, 25),
      monthly("kira", "expense", 1_100_000, 5),
    ];
    const s = summary(makeData(tight, []));
    // January rent sends the balance negative on the 5th, before salary on the 25th. The month
    // closes 100,000 below its opening balance.
    const jan = s.months[1]!;
    expect(jan.low.date).toBe("2027-01-05");
    expect(s.firstNegativeDay).not.toBeNull();
    // The balance falls by 100,000 each month. Rent pushes it negative before payday.
    expect(s.firstNegativeMonth).not.toBeNull();
    const neg = s.months.find((m) => m.month === s.firstNegativeMonth)!;
    expect(neg.closing).toBeLessThan(0);
  });

  it("omits warnings when balances stay positive", () => {
    const s = summary(makeData([monthly("maas", "income", 3_000_000, 1)], []));
    expect(s.firstNegativeMonth).toBeNull();
    expect(s.firstNegativeDay).toBeNull();
    expect(s.totals.net).toBe(s.totals.income - s.totals.expense);
  });

  it("counts card spending in the statement month and preserves chained balances", () => {
    const kart: Account = {
      id: "kart",
      name: "Kart",
      type: "card",
      statementDay: 10,
      dueDay: 20,
      openingBalance: 0,
      openingDate: "2026-11-01",
    };
    const tx: Transaction[] = [
      { id: "c1", date: "2026-12-15", kind: "expense", amount: 300_000, accountId: "kart" },
    ];
    const data = makeData([], tx, [NAKIT, kart]);
    const s = summary(data);
    const dec = s.months[0]!;
    const jan = s.months[1]!;
    // The December 15 purchase appears on the January 10 statement, due January 20.
    expect(dec.expense).toBe(0);
    expect(jan.expense).toBe(300_000);
    expect(dec.opening! + dec.net).toBe(dec.closing);
  });

  it("sums expenses when accounts opened this month and no opening balance is known", () => {
    const yeni: Account = { ...NAKIT, openingDate: "2026-12-03" };
    const s = summary(
      makeData([], [{ id: "x", date: "2026-12-04", kind: "expense", amount: 10_000 }], [yeni]),
    );
    expect(s.months[0]!.opening).toBeNull();
    expect(s.months[0]!.expense).toBe(10_000);
    expect(s.months[1]!.opening).toBe(s.months[0]!.closing);
  });

  it("includes only complete months when the forecast is short", () => {
    const data = makeData(items, transactions);
    expect(aheadMonths(data, buildForecast(data, TODAY, 60), TODAY).months).toHaveLength(2);
  });

  it("builds a 12-month forecast quickly for dense data", () => {
    const many = Array.from({ length: 40 }, (_, i) =>
      monthly(`k${i}`, "expense", 10_000 + i, (i % 28) + 1),
    );
    const data = makeData(many, []);
    const t0 = performance.now();
    summary(data);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe("12 periods starting on the 15th", () => {
  it("chains periods from the 15th through the 14th without counting any day twice", () => {
    const periods = aheadPeriods(TODAY, 15);
    expect(periods).toHaveLength(AHEAD_MONTHS);
    expect(periods[0]).toEqual({ start: "2026-12-15", end: "2027-01-14" });
    expect(periods[1]).toEqual({ start: "2027-01-15", end: "2027-02-14" });
    for (let i = 1; i < periods.length; i++) {
      expect(periods[i]!.start).toBe(addDays(periods[i - 1]!.end, 1));
    }
    // The 14th still belongs to the previous period.
    expect(aheadPeriods("2026-12-14", 15)[0]).toEqual({ start: "2026-11-15", end: "2026-12-14" });
  });

  it("moves day 31 to the last day of shorter months and keeps periods contiguous", () => {
    const p = aheadPeriods("2027-01-31", 31);
    expect(p[0]).toEqual({ start: "2027-01-31", end: "2027-02-27" });
    expect(p[1]).toEqual({ start: "2027-02-28", end: "2027-03-30" });
  });

  it("counts payday on the first day of each period and matches forecast closing balances", () => {
    const data = makeData(
      [monthly("maas", "income", 3_000_000, 15), monthly("kira", "expense", 1_500_000, 1)],
      [],
    );
    const forecast = buildForecast(data, TODAY, aheadHorizonDays(TODAY, 15));
    const s = aheadMonths(data, forecast, TODAY, 15);
    expect(s.months).toHaveLength(AHEAD_MONTHS);
    const second = s.months[1]!;
    expect(second.start).toBe("2027-01-15");
    expect(second.income).toBe(3_000_000);
    expect(second.expense).toBe(1_500_000);
    const byDate = new Map(forecast.days.map((d) => [d.date, d.closing]));
    for (const m of s.months) expect(m.closing).toBe(byDate.get(m.end));
    for (let i = 1; i < s.months.length; i++) {
      expect(s.months[i]!.opening).toBe(s.months[i - 1]!.closing);
    }
  });

  it("uses calendar months when the start day is 1", () => {
    expect(aheadPeriods(TODAY, 1)[0]).toEqual({ start: "2026-12-01", end: "2026-12-31" });
  });
});
