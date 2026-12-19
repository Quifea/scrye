import { describe, expect, it } from "vitest";
import { sumMoney, type Kurus } from "@/core";
import type { Account, RuleItem, ScryeData, Transaction } from "@/storage";
import { categoryBreakdown } from "./dashboard";
import { monthLedger, UNCATEGORIZED, type LedgerRow } from "./ledger";
import { buildForecast } from "./model";
import {
  basisOf,
  categoryColors,
  donutArcs,
  MAX_SLICES,
  monthSummary,
  OTHER_KEY,
  percents,
  ringPath,
  sliceSide,
} from "./monthSummary";

const TODAY = "2026-12-12";

const NAKIT: Account = { id: "nakit", name: "Nakit", type: "cash", openingBalance: 0 };
const KART: Account = { id: "kart", name: "Kart", type: "card", statementDay: 10, dueDay: 20 };

function makeData(opts: {
  items?: RuleItem[];
  transactions?: Transaction[];
  budgets?: Record<string, Kurus>;
}): ScryeData {
  return {
    initialized: true,
    config: { version: 1, lang: "tr", currency: "TRY", budgets: opts.budgets },
    accounts: [NAKIT, KART],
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

let seq = 0;
function tx(
  date: string,
  kind: "income" | "expense",
  amount: Kurus,
  extra: Partial<Transaction> = {},
): Transaction {
  return { id: `t-${++seq}`, date, kind, amount, ...extra };
}

function row(category: string, actual: Kurus, pending = 0): LedgerRow {
  return { category, actual, pending, expected: actual + pending, over: false, items: [] };
}

// ---------- Percentages ----------

describe("percents", () => {
  it("Uses largest remainders so percentages add up to 100", () => {
    expect(percents([1, 1, 1])).toEqual([34, 33, 33]);
    expect(percents([2, 1])).toEqual([67, 33]);
    expect(percents([994, 6])).toEqual([99, 1]);
    expect(percents([995, 5])).toEqual([100, 0]); // Earlier entries win ties.
    expect(percents([9_990, 5, 5])).toEqual([100, 0, 0]);
    const p = percents([123_457, 98_765, 4_321, 1]);
    expect(p.reduce((s, n) => s + n, 0)).toBe(100);
  });

  it("Handles empty input and zero totals", () => {
    expect(percents([])).toEqual([]);
    expect(percents([0, 0])).toEqual([0, 0]);
  });
});

// ---------- Slices ----------

describe("sliceSide", () => {
  it("Produces no slices for zero totals or budget-only categories", () => {
    expect(sliceSide([], "expected")).toEqual({ slices: [], total: 0, actual: 0, pending: 0 });
    expect(sliceSide([row("Eğlence", 0)], "expected").slices).toEqual([]);
  });

  it("Sorts slices by size and excludes planned amounts in closed months", () => {
    const rows = [row("Market", 30_000, 10_000), row("Ev", 50_000), row("Fatura", 0, 20_000)];
    const open = sliceSide(rows, "expected");
    expect(open.slices.map((s) => [s.category, s.value, s.percent, s.color])).toEqual([
      ["Ev", 50_000, 46, 0],
      ["Market", 40_000, 36, 1],
      ["Fatura", 20_000, 18, 2],
    ]);
    expect(open).toMatchObject({ total: 110_000, actual: 80_000, pending: 30_000 });

    const closed = sliceSide(rows, "actual");
    expect(closed.slices.map((s) => [s.category, s.actual, s.pending, s.value])).toEqual([
      ["Ev", 50_000, 0, 50_000],
      ["Market", 30_000, 0, 30_000],
    ]);
    expect(closed).toMatchObject({ total: 80_000, actual: 80_000, pending: 0 });
  });

  it("Groups categories below 3% in Other and keeps a lone small category named", () => {
    const many = sliceSide(
      [row("Ev", 900_000), row("Market", 60_000), row("Kitap", 20_000), row("Kahve", 20_000)],
      "expected",
    );
    expect(many.slices.map((s) => s.key)).toEqual(["ev", "market", OTHER_KEY]);
    const other = many.slices.at(-1);
    expect(other).toMatchObject({
      other: true,
      category: "",
      members: ["Kahve", "Kitap"],
      value: 40_000,
      percent: 4,
      color: -1,
    });

    const lone = sliceSide([row("Ev", 990_000), row("Kahve", 10_000)], "expected");
    expect(lone.slices.map((s) => [s.category, s.other])).toEqual([
      ["Ev", false],
      ["Kahve", false],
    ]);
  });

  it("Caps slices at MAX_SLICES by grouping excess categories in Other", () => {
    const rows = ["A", "B", "C", "D", "E", "F", "G", "H"].map((c, i) =>
      row(c, 100_000 - i * 1_000),
    );
    const side = sliceSide(rows, "expected");
    expect(side.slices).toHaveLength(MAX_SLICES);
    expect(side.slices.map((s) => s.category)).toEqual(["A", "B", "C", "D", "E", ""]);
    expect(side.slices.at(-1)?.members).toEqual(["F", "G", "H"]);
    expect(sumMoney(side.slices.map((s) => s.value))).toBe(side.total);
    expect(side.slices.reduce((s, x) => s + x.percent, 0)).toBe(100);
  });

  it("Keeps exactly MAX_SLICES categories separate", () => {
    const rows = ["A", "B", "C", "D", "E", "F"].map((c) => row(c, 10_000));
    expect(sliceSide(rows, "expected").slices.every((s) => !s.other)).toBe(true);
  });

  it("Merges an existing Other category into the rollup and keeps it last", () => {
    const merged = sliceSide(
      [row("Ev", 900_000), row("diğer", 50_000), row("Kitap", 10_000), row("Kahve", 10_000)],
      "expected",
    );
    expect(merged.slices.map((s) => s.category)).toEqual(["Ev", "diğer"]);
    expect(merged.slices[1]).toMatchObject({
      key: OTHER_KEY,
      other: true,
      members: ["Kahve", "Kitap"],
      value: 70_000,
    });

    const alone = sliceSide([row("Other", 60_000), row("Ev", 40_000)], "expected");
    expect(alone.slices.map((s) => [s.category, s.other, s.color])).toEqual([
      ["Ev", false, 0],
      ["Other", true, -1],
    ]);
  });

  it("Adds both actual and planned amounts to Other", () => {
    const side = sliceSide(
      [row("Ev", 900_000), row("Kitap", 5_000, 5_000), row("Kahve", 0, 8_000)],
      "expected",
    );
    expect(side.slices.at(-1)).toMatchObject({ actual: 5_000, pending: 13_000, value: 18_000 });
  });
});

// ---------- Month summary from data ----------

describe("monthSummary", () => {
  const items: RuleItem[] = [
    monthly("kira", "expense", 1_500_000, 1, { category: "Ev" }),
    monthly("Elektrik", "expense", 50_000, 20, { category: "Fatura" }),
    monthly("Su", "expense", 20_000, 8, { category: "fatura" }), // Unpaid and overdue in December.
    monthly("netflix", "expense", 19_999, 5, { category: "Abonelik", accountId: "kart" }),
    monthly("maas", "income", 3_000_000, 15, { category: "Maaş" }),
    monthly("iade", "income", 1_000, 3, { accountId: "kart" }), // Card refund.
  ];
  const transactions = [
    tx("2026-12-01", "expense", 1_500_000, { itemId: "kira", planned: "2026-12-01" }),
    tx("2026-11-01", "expense", 1_500_000, { itemId: "kira", planned: "2026-11-01" }),
    tx("2026-11-08", "expense", 20_000, { itemId: "Su", planned: "2026-11-08" }),
    tx("2026-11-15", "income", 3_000_000, { itemId: "maas", planned: "2026-11-15" }),
    tx("2026-11-25", "expense", 300_000, {
      accountId: "kart",
      installments: 3,
      category: "Elektronik",
    }),
    tx("2026-12-03", "expense", 30_000, { category: "Fatura" }),
    tx("2026-12-10", "expense", 45_000, { category: "Market" }),
    tx("2026-12-20", "expense", 10_000, { category: "market" }), // Future transaction.
    tx("2026-12-02", "income", 10_000), // Uncategorized income.
    tx("2026-12-04", "income", 7_000, { accountId: "kart" }), // Card refund.
    tx("2026-11-10", "expense", 4_000), // Uncategorized expense.
  ];
  const data = makeData({ items, transactions, budgets: { Eğlence: 50_000 } });

  it("Returns empty summaries for every month with no data", () => {
    const s = monthSummary(makeData({}), "2026-12", TODAY);
    expect(s).toMatchObject({
      tense: "current",
      basis: "expected",
      net: 0,
      income: { slices: [], total: 0 },
      expense: { slices: [], total: 0 },
      unpaid: { income: 0, expense: 0 },
    });
  });

  it("Leaves expenses empty when there is only income", () => {
    const s = monthSummary(
      makeData({ transactions: [tx("2026-12-01", "income", 250_000, { category: "Maaş" })] }),
      "2026-12",
      TODAY,
    );
    expect(s.expense.slices).toEqual([]);
    expect(s.income.slices.map((x) => [x.category, x.value, x.percent])).toEqual([
      ["Maaş", 250_000, 100],
    ]);
    expect(s.net).toBe(250_000);
  });

  it("Combines actuals and plans, counts due card items as actual, and excludes refunds", () => {
    const s = monthSummary(data, "2026-12", TODAY);
    expect(s).toMatchObject({ tense: "current", basis: "expected" });
    const byCat = Object.fromEntries(
      s.expense.slices.map((x) => [x.category || "(diğer)", [x.actual, x.pending]]),
    );
    expect(byCat).toEqual({
      Ev: [1_500_000, 0],
      Elektronik: [0, 100_000], // Planned card installment on December 25.
      Fatura: [30_000, 70_000], // December 20 electricity bill and overdue water bill.
      Market: [45_000, 10_000],
      Abonelik: [19_999, 0], // Automatic card charge on December 5.
    });
    expect(s.income.slices.map((x) => [x.category, x.actual, x.pending])).toEqual([
      ["Maaş", 0, 3_000_000],
      [UNCATEGORIZED, 10_000, 0],
    ]);
    expect(s.income.total).toBe(3_010_000); // Excludes card refunds.
    expect(s.expense.total).toBe(1_774_999);
    expect(s.net).toBe(3_010_000 - 1_774_999);
    expect(s.unpaid).toEqual({ income: 0, expense: 0 });
  });

  it("Uses only actuals for closed months and reports unpaid amounts separately", () => {
    const s = monthSummary(data, "2026-11", TODAY);
    expect(s).toMatchObject({ tense: "past", basis: "actual" });
    // Groups three categories below 3% in Other.
    expect(s.expense.slices.map((x) => [x.category, x.value, x.pending, x.members])).toEqual([
      ["Ev", 1_500_000, 0, []],
      ["Elektronik", 100_000, 0, []], // First of three installments, on the purchase date.
      ["", 43_999, 0, ["fatura", "Abonelik", UNCATEGORIZED]], // Water and card charge.
    ]);
    expect(s.expense.pending).toBe(0);
    // The November 20 electricity bill appears only in unpaid.
    expect(s.unpaid).toEqual({ income: 0, expense: 50_000 });
    expect(s.income.total).toBe(3_000_000);
  });

  it("Uses planned amounts in future months and allocates card installments by month", () => {
    const s = monthSummary(data, "2027-01", TODAY);
    expect(s).toMatchObject({ tense: "future", basis: "expected" });
    expect(s.expense.actual).toBe(0);
    expect(s.expense.slices.find((x) => x.category === "Elektronik")?.pending).toBe(100_000);
  });

  it("Matches Ledger totals and the dashboard breakdown", () => {
    const f = buildForecast(data, TODAY, 120);
    for (const ym of ["2026-10", "2026-11", "2026-12", "2027-01", "2027-02"]) {
      const s = monthSummary(data, ym, TODAY);
      const ledger = monthLedger(data, ym, TODAY);
      expect(s.ledgerTotals).toEqual(ledger.totals);
      // Uses the actual total for closed months and the expected total for other months.
      expect(s.expense.total).toBe(basisOf(ledger.totals.expense, s.basis));
      expect(s.income.total).toBe(basisOf(ledger.totals.income, s.basis));
      expect(s.net).toBe(basisOf(ledger.totals.net, s.basis));
      for (const side of [s.income, s.expense]) {
        expect(sumMoney(side.slices.map((x) => x.value))).toBe(side.total);
        expect(sumMoney(side.slices.map((x) => x.actual))).toBe(side.actual);
        expect(sumMoney(side.slices.map((x) => x.pending))).toBe(side.pending);
        if (side.slices.length) expect(side.slices.reduce((a, x) => a + x.percent, 0)).toBe(100);
      }
      if (s.basis === "actual") {
        expect(s.unpaid.expense).toBe(ledger.totals.expense.pending);
      }
      // Matches the dashboard's expense total for current and future months.
      if (s.tense !== "past") {
        const shares = categoryBreakdown(data, f, ym, TODAY, 99);
        expect(s.expense.total).toBe(sumMoney(shares.map((x) => x.paid + x.planned)));
      }
    }
  });
});

// ---------- Geometry ----------

describe("donutArcs", () => {
  it("Joins arcs through 1 and puts actual segments before planned segments", () => {
    const arcs = donutArcs([
      { key: "a", actual: 30, pending: 10, value: 40 },
      { key: "b", actual: 0, pending: 40, value: 40 },
      { key: "c", actual: 20, pending: 0, value: 20 },
    ]);
    expect(arcs).toEqual([
      {
        key: "a",
        whole: { start: 0, end: 0.4 },
        solid: { start: 0, end: 0.3 },
        faded: { start: 0.3, end: 0.4 },
      },
      { key: "b", whole: { start: 0.4, end: 0.8 }, solid: null, faded: { start: 0.4, end: 0.8 } },
      { key: "c", whole: { start: 0.8, end: 1 }, solid: { start: 0.8, end: 1 }, faded: null },
    ]);
  });

  it("Returns no arcs for empty input", () => {
    expect(donutArcs([])).toEqual([]);
  });
});

describe("ringPath", () => {
  it("Draws a quarter ring", () => {
    expect(ringPath({ start: 0, end: 0.25 }, 10, 5)).toBe(
      "M 0 -10 A 10 10 0 0 1 10 0 L 5 0 A 5 5 0 0 0 0 -5 Z",
    );
  });

  it("Uses the large-arc flag over half a ring and two half-arcs for a full ring", () => {
    expect(ringPath({ start: 0, end: 0.75 }, 10, 5)).toContain("A 10 10 0 1 1 -10 0");
    const full = ringPath({ start: 0, end: 1 }, 10, 5);
    expect(full.match(/A /g)).toHaveLength(4);
    expect(ringPath({ start: 0.3, end: 0.3 }, 10, 5)).toBe("");
  });
});

// ---------- Category colors ----------

describe("categoryColors", () => {
  const order = ["Maaş", "Ev", "Fatura", "Market", "Yeme-içme", "Ulaşım", "Sağlık", "Kart"];

  it("Assigns colors 0 through 7 by category list order regardless of slice size", () => {
    const c = categoryColors(order, ["Market", "Ev", "Kart"]);
    expect([...c.entries()]).toEqual([
      ["market", 3],
      ["ev", 1],
      ["kart", 7],
    ]);
    // Case and spelling variants match the same category.
    expect(categoryColors(order, ["MARKET"]).get("market")).toBe(3);
  });

  it("Assigns later or unlisted categories the first unused color", () => {
    const c = categoryColors(order, ["Ev", "Kitap", "Maaş", "Kahve"]);
    expect(c.get("ev")).toBe(1);
    expect(c.get("maaş")).toBe(0);
    expect(c.get("kitap")).toBe(2); // Colors 0 and 1 are taken.
    expect(c.get("kahve")).toBe(3);
  });

  it("Keeps Other neutral and cycles colors beyond eight visible categories", () => {
    expect(categoryColors([...order, "Diğer"], ["Diğer", "Other"]).get("diğer")).toBe(-1);
    expect(categoryColors(["Diğer", "Ev"], ["Ev"]).get("ev")).toBe(1);
    const many = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
    const c = categoryColors([], many);
    expect(many.map((m) => c.get(m.toLocaleLowerCase("tr")))).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 0, 1,
    ]);
  });

  it("Keeps category colors consistent across monthly summaries", () => {
    const data = makeData({
      transactions: [
        tx("2026-11-03", "expense", 90_000, { category: "Market" }),
        tx("2026-11-04", "expense", 10_000, { category: "Ev" }),
        tx("2026-12-03", "expense", 10_000, { category: "Market" }),
        tx("2026-12-04", "expense", 90_000, { category: "Ev" }),
      ],
    });
    const colorsOf = (ym: string) =>
      Object.fromEntries(
        monthSummary(data, ym, TODAY).expense.slices.map((x) => [x.category, x.color]),
      );
    // Built-in Turkish category order starts with salary, housing, bills, and groceries.
    expect(colorsOf("2026-11")).toEqual({ Market: 3, Ev: 1 });
    expect(colorsOf("2026-12")).toEqual({ Ev: 1, Market: 3 });
  });

  it("Uses the configured category order", () => {
    const data = makeData({
      transactions: [tx("2026-12-03", "expense", 10_000, { category: "Market" })],
    });
    data.config.categories = ["Market", "Ev"];
    expect(monthSummary(data, "2026-12", TODAY).expense.slices[0]?.color).toBe(0);
  });
});
