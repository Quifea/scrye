import { describe, expect, it } from "vitest";
import {
  ForecastError,
  forecast,
  nextIncome,
  spendable,
  variableAllocations,
  type ForecastInput,
  type PlannedItem,
} from "./forecast";
import { sumMoney } from "./money";

const TL = (lira: number) => lira * 100;

// 2026-12-11 and 2027-01-01 are Fridays. 2026-12-15 and 2027-01-05 are Tuesdays.
const maas: PlannedItem = {
  id: "maas",
  name: "Maaş",
  kind: "income",
  amount: TL(30000),
  rule: { freq: "monthly", start: "2026-01-01", monthDays: [1], weekend: "before" },
};
const kira: PlannedItem = {
  id: "kira",
  name: "Kira",
  kind: "expense",
  amount: TL(15000),
  rule: { freq: "monthly", start: "2026-01-05" },
};
const kart: PlannedItem = {
  id: "kart",
  name: "Kredi kartı",
  kind: "expense",
  amount: TL(8000),
  rule: { freq: "monthly", start: "2026-01-15" },
};

const base: ForecastInput = {
  today: "2026-12-11",
  openingBalance: TL(5000),
  items: [maas, kira, kart],
  horizonDays: 31,
};

const closingOn = (result: ReturnType<typeof forecast>, date: string) =>
  result.days.find((d) => d.date === date)?.closing;

describe("daily balances", () => {
  it("includes today in the horizonDays window", () => {
    const result = forecast(base);
    expect(result.days).toHaveLength(31);
    expect(result.days[0]?.date).toBe("2026-12-11");
    expect(result.days[30]?.date).toBe("2027-01-10");
  });

  it("carries each closing balance into the next day's opening balance", () => {
    const { days } = forecast(base);
    for (let i = 1; i < days.length; i++) expect(days[i]?.opening).toBe(days[i - 1]?.closing);
    expect(days[0]?.opening).toBe(TL(5000));
  });

  it("assigns events to the correct day with the correct sign", () => {
    const result = forecast(base);
    expect(closingOn(result, "2026-12-14")).toBe(TL(5000));
    expect(closingOn(result, "2026-12-15")).toBe(TL(-3000));
    expect(closingOn(result, "2027-01-01")).toBe(TL(27000));
    expect(closingOn(result, "2027-01-05")).toBe(TL(12000));
    const jan1 = result.days.find((d) => d.date === "2027-01-01");
    expect(jan1?.events).toMatchObject([
      { itemId: "maas", amount: TL(30000), nominal: "2027-01-01" },
    ]);
  });

  it("identifies the first negative day and the lowest balance", () => {
    const result = forecast(base);
    expect(result.firstNegativeDay).toBe("2026-12-15");
    expect(result.lowest).toEqual({ date: "2026-12-15", balance: TL(-3000) });
    expect(spendable(result)).toBe(0);
  });

  it("returns null if the balance stays nonnegative", () => {
    const result = forecast({ ...base, openingBalance: TL(9000) });
    expect(result.firstNegativeDay).toBeNull();
    expect(spendable(result)).toBe(TL(1000));
  });

  it("moves weekend pay to the preceding Friday", () => {
    // Sunday 2026-11-01 moves to Friday 2026-10-30.
    const result = forecast({ ...base, today: "2026-10-28", horizonDays: 7, items: [maas] });
    expect(result.days.find((d) => d.date === "2026-10-30")?.income).toBe(TL(30000));
    expect(result.days.find((d) => d.date === "2026-11-01")?.income).toBe(0);
  });

  it("orders income before expenses on the same day", () => {
    const sameDay: PlannedItem = {
      ...kira,
      id: "fatura",
      name: "Fatura",
      rule: { freq: "monthly", start: "2026-01-01" },
    };
    const result = forecast({
      ...base,
      today: "2027-01-01",
      horizonDays: 1,
      items: [sameDay, maas],
    });
    expect(result.days[0]?.events.map((e) => e.itemId)).toEqual(["maas", "fatura"]);
    expect(result.days[0]?.income).toBe(TL(30000));
    expect(result.days[0]?.expense).toBe(TL(-15000));
  });

  it("uses the amount from the exception", () => {
    const zam: PlannedItem = {
      ...kira,
      rule: { ...kira.rule, exceptions: [{ date: "2027-01-05", amount: TL(17500) }] },
    };
    const result = forecast({ ...base, items: [zam] });
    expect(result.days.find((d) => d.date === "2027-01-05")?.expense).toBe(TL(-17500));
  });
});

describe("settled and overdue occurrences", () => {
  it("excludes settled occurrences from the forecast", () => {
    const result = forecast({ ...base, settled: [{ itemId: "kart", nominal: "2026-12-15" }] });
    expect(result.firstNegativeDay).toBeNull();
    expect(closingOn(result, "2027-01-05")).toBe(TL(20000));
    expect(spendable(result)).toBe(TL(5000));
  });

  it("books overdue expenses today and lists overdue income separately", () => {
    const result = forecast({ ...base, lookbackFrom: "2026-12-01" });
    expect(result.overdue.map((e) => [e.itemId, e.nominal])).toEqual([
      ["maas", "2026-12-01"],
      ["kira", "2026-12-05"],
    ]);
    expect(result.days[0]?.events).toMatchObject([
      { itemId: "kira", overdue: true, date: "2026-12-05" },
    ]);
    expect(result.days[0]?.closing).toBe(TL(-10000));
    expect(result.firstNegativeDay).toBe("2026-12-11");
  });

  it("excludes settled occurrences from the overdue list", () => {
    const result = forecast({
      ...base,
      lookbackFrom: "2026-12-01",
      settled: [
        { itemId: "maas", nominal: "2026-12-01" },
        { itemId: "kira", nominal: "2026-12-05" },
      ],
    });
    expect(result.overdue).toEqual([]);
  });

  it("ignores past occurrences when no lookback is set", () => {
    expect(forecast(base).overdue).toEqual([]);
  });
});

describe("variable spending budget", () => {
  it("spreads the unspent budget over the rest of the current month", () => {
    const result = forecast({
      ...base,
      items: [],
      variableBudget: { monthly: TL(3100), spentThisMonth: TL(1000) },
    });
    // December has 21 days left (11–31), so 2100 / 21 = TRY 100. January has 3100 / 31.
    for (const day of result.days) expect(day.variable).toBe(TL(-100));
    expect(result.days.at(-1)?.closing).toBe(TL(5000) - 31 * TL(100));
  });

  it("allocates zero for the current month when the budget is exceeded", () => {
    const allocations = variableAllocations(
      { monthly: TL(3000), spentThisMonth: TL(3500) },
      "2026-12-11",
      "2026-12-31",
    );
    expect([...allocations.values()].every((v) => v === 0)).toBe(true);
  });

  it("assigns remaining minor units to the last day to preserve the monthly total", () => {
    const allocations = variableAllocations({ monthly: 1000 }, "2026-02-01", "2026-03-31");
    const feb = [...allocations].filter(([d]) => d.startsWith("2026-02")).map(([, v]) => v);
    expect(feb).toHaveLength(28);
    expect(sumMoney(feb)).toBe(1000);
    expect(allocations.get("2026-02-01")).toBe(35);
    expect(allocations.get("2026-02-28")).toBe(55);
    const mar = [...allocations].filter(([d]) => d.startsWith("2026-03")).map(([, v]) => v);
    expect(sumMoney(mar)).toBe(1000);
  });

  it("allocates only days in the window when it ends mid-month", () => {
    const allocations = variableAllocations({ monthly: TL(3100) }, "2027-01-01", "2027-01-10");
    expect(allocations.size).toBe(10);
  });
});

describe("monthly summary", () => {
  it("totals income, expenses, variable spending, net, and closing balance", () => {
    const result = forecast({
      ...base,
      settled: [{ itemId: "kart", nominal: "2026-12-15" }],
      variableBudget: { monthly: TL(3100), spentThisMonth: TL(1000) },
    });
    expect(result.months).toEqual([
      {
        month: "2026-12",
        income: 0,
        expense: 0,
        variable: TL(-2100),
        net: TL(-2100),
        closing: TL(2900),
      },
      {
        month: "2027-01",
        income: TL(30000),
        expense: TL(-15000),
        variable: TL(-1000),
        net: TL(14000),
        closing: TL(16900),
      },
    ]);
  });

  it("orders months across year boundaries", () => {
    const result = forecast({ ...base, horizonDays: 90 });
    expect(result.months.map((m) => m.month)).toEqual(["2026-12", "2027-01", "2027-02", "2027-03"]);
  });
});

describe("spendable amount and next income", () => {
  it("calculates spendable cash through a given date", () => {
    const result = forecast({
      ...base,
      settled: [{ itemId: "kart", nominal: "2026-12-15" }],
      openingBalance: TL(1000),
    });
    // The minimum is 1000 through 2027-01-05. The later balance after rent is 1000 + 30000 - 15000.
    expect(spendable(result, "2026-12-31")).toBe(TL(1000));
    expect(spendable(result)).toBe(TL(1000));
  });

  it("nextIncome", () => {
    const result = forecast(base);
    expect(nextIncome(result)).toMatchObject({ itemId: "maas", date: "2027-01-01" });
    expect(nextIncome(forecast({ ...base, items: [kira] }))).toBeNull();
  });
});

describe("ended and count-limited rules", () => {
  it("excludes rules that have ended", () => {
    const eski: PlannedItem = {
      ...kira,
      id: "eski",
      rule: { freq: "monthly", start: "2025-01-05", end: "2025-12-05" },
    };
    const result = forecast({ ...base, items: [eski] });
    expect(result.days.every((d) => d.events.length === 0)).toBe(true);
  });

  it("includes the remaining installments of a purchase", () => {
    const taksit: PlannedItem = {
      id: "telefon",
      name: "Telefon taksidi",
      kind: "expense",
      amount: TL(2500),
      rule: { freq: "monthly", start: "2026-10-20", count: 3 },
    };
    const result = forecast({ ...base, items: [taksit], horizonDays: 120 });
    const events = result.days.flatMap((d) => d.events);
    expect(events.map((e) => e.date)).toEqual(["2026-12-20"]);
  });
});

describe("input validation", () => {
  it.each<[string, Partial<ForecastInput>]>([
    ["bugün", { today: "2026-13-01" }],
    ["bakiye", { openingBalance: 1.5 }],
    ["gün sayısı", { horizonDays: 0 }],
    ["geriye bakış", { lookbackFrom: "dün" }],
    ["aynı kimlik", { items: [kira, kira] }],
    ["negatif tutar", { items: [{ ...kira, amount: -5 }] }],
    ["bozuk kural", { items: [{ ...kira, rule: { freq: "monthly", start: "2026-02-30" } }] }],
    ["bütçe", { variableBudget: { monthly: -1 } }],
  ])("error: %s", (_, patch) => {
    expect(() => forecast({ ...base, ...patch })).toThrow(ForecastError);
  });
});

describe("credit cards", () => {
  // The statement closes on the 20th and is due on the 5th, shifted to Monday on weekends.
  // The December statement is due January 5. The November statement was due December 7.
  const kk = {
    accountId: "kk",
    name: "Bonus",
    cycle: { statementDay: 20, dueDay: 5 },
    charges: [],
  };
  const netflix: PlannedItem = {
    id: "netflix",
    name: "Netflix",
    kind: "expense",
    amount: TL(200),
    rule: { freq: "monthly", start: "2026-01-12" },
    accountId: "kk",
  };
  const cardBase: ForecastInput = {
    today: "2026-12-11",
    openingBalance: TL(1000),
    items: [netflix],
    horizonDays: 31,
    cards: [kk],
  };
  const eventsOn = (result: ReturnType<typeof forecast>, date: string) =>
    result.days.find((d) => d.date === date)?.events ?? [];

  it("books a card-linked item on the statement's due date", () => {
    const result = forecast(cardBase);
    expect(eventsOn(result, "2026-12-12")).toEqual([]);
    const [event] = eventsOn(result, "2027-01-05");
    expect(event).toEqual({
      itemId: "card:kk:2027-01-05",
      name: "Bonus ekstresi",
      kind: "expense",
      amount: -TL(200),
      nominal: "2026-12-20",
      date: "2027-01-05",
      overdue: false,
      card: {
        accountId: "kk",
        closing: "2026-12-20",
        lines: [
          {
            sourceId: "netflix",
            name: "Netflix",
            amount: TL(200),
            sourceDate: "2026-12-12",
            nominal: "2026-12-12",
            planned: true,
          },
        ],
      },
    });
    expect(closingOn(result, "2027-01-04")).toBe(TL(1000));
    expect(closingOn(result, "2027-01-05")).toBe(TL(800));
  });

  it("uses the item's rescheduled date to determine its statement", () => {
    const moved: PlannedItem = {
      ...netflix,
      rule: { ...netflix.rule, exceptions: [{ date: "2026-12-12", moveTo: "2026-12-21" }] },
    };
    const result = forecast({ ...cardBase, items: [moved], horizonDays: 70 });
    expect(eventsOn(result, "2027-01-05")).toEqual([]);
    const [event] = eventsOn(result, "2027-02-05");
    expect(event?.card?.lines.map((l) => [l.sourceDate, l.nominal])).toEqual([
      ["2026-12-21", "2026-12-12"],
      ["2027-01-12", "2027-01-12"],
    ]);
    expect(event?.amount).toBe(-TL(400));
  });

  it("excludes settled card items from statements", () => {
    const result = forecast({
      ...cardBase,
      settled: [{ itemId: "netflix", nominal: "2026-12-12" }],
    });
    expect(result.days.flatMap((d) => d.events)).toEqual([]);
  });

  it("spreads installments across months", () => {
    const result = forecast({
      ...cardBase,
      items: [],
      horizonDays: 100,
      cards: [
        {
          ...kk,
          charges: [
            { id: "tel", name: "Telefon", date: "2026-11-25", amount: TL(3600), installments: 3 },
          ],
        },
      ],
    });
    const cardEvents = result.days.flatMap((d) => d.events);
    expect(cardEvents.map((e) => [e.date, e.amount])).toEqual([
      ["2027-01-05", -TL(1200)],
      ["2027-02-05", -TL(1200)],
      ["2027-03-05", -TL(1200)],
    ]);
    expect(cardEvents[1]?.card?.lines[0]).toMatchObject({ sourceId: "tel", index: 2, count: 3 });
    expect(result.months.find((m) => m.month === "2027-02")?.expense).toBe(-TL(1200));
  });

  it("treats statements due before today as paid", () => {
    const result = forecast({
      ...cardBase,
      lookbackFrom: "2026-11-01",
      cards: [
        {
          ...kk,
          charges: [{ id: "eski", name: "Eski", date: "2026-11-10", amount: TL(999) }],
        },
      ],
    });
    // The 2026-11-12 occurrence was on the statement due 2026-12-07, which is treated as paid.
    expect(result.overdue).toEqual([]);
    const events = result.days.flatMap((d) => d.events);
    expect(events).toHaveLength(1);
    expect(events[0]?.card?.lines.map((l) => l.sourceDate)).toEqual(["2026-12-12"]);
  });

  it("includes past occurrences on open statements", () => {
    const item: PlannedItem = { ...netflix, rule: { freq: "once", start: "2026-12-01" } };
    const withLookback = forecast({ ...cardBase, items: [item], lookbackFrom: "2026-11-01" });
    expect(eventsOn(withLookback, "2027-01-05")[0]?.amount).toBe(-TL(200));
    expect(withLookback.overdue).toEqual([]);
    // Card items look back about 70 days even without an overdue lookback.
    // Last month's occurrence is on an unpaid statement.
    const without = forecast({ ...cardBase, items: [item] });
    expect(eventsOn(without, "2027-01-05")[0]?.amount).toBe(-TL(200));
  });

  it("includes due dates through the last day of the forecast", () => {
    expect(forecast({ ...cardBase, horizonDays: 25 }).days.flatMap((d) => d.events)).toEqual([]);
    const result = forecast({ ...cardBase, horizonDays: 26 });
    expect(result.days.at(-1)?.date).toBe("2027-01-05");
    expect(eventsOn(result, "2027-01-05")).toHaveLength(1);
  });

  it("combines card and bank items", () => {
    const result = forecast({ ...cardBase, items: [netflix, kira, maas] });
    const day = result.days.find((d) => d.date === "2027-01-05");
    expect(day?.events.map((e) => e.itemId).sort()).toEqual(["card:kk:2027-01-05", "kira"]);
    expect(day?.expense).toBe(-TL(15200));
    expect(closingOn(result, "2027-01-05")).toBe(TL(1000) + TL(30000) - TL(15200));
    expect(result.firstNegativeDay).toBeNull();
  });

  it("treats a non-card accountId as a regular item", () => {
    const bank: PlannedItem = { ...netflix, accountId: "banka" };
    const result = forecast({ ...cardBase, items: [bank] });
    expect(eventsOn(result, "2026-12-12")[0]?.itemId).toBe("netflix");
  });

  it("reduces debt with refunds and omits statements with no payment due", () => {
    const refund: PlannedItem = {
      id: "iade",
      name: "İade",
      kind: "income",
      amount: TL(50),
      rule: { freq: "once", start: "2026-12-14" },
      accountId: "kk",
    };
    const mixed = forecast({ ...cardBase, items: [netflix, refund] });
    expect(eventsOn(mixed, "2027-01-05")[0]?.amount).toBe(-TL(150));

    // A refund-only statement leaves a credit on the card and creates no cash payment.
    const only = forecast({ ...cardBase, items: [refund] });
    expect(eventsOn(only, "2027-01-05")).toEqual([]);

    const zero = forecast({
      ...cardBase,
      cards: [
        {
          ...kk,
          charges: [{ id: "c", name: "İade", date: "2026-12-13", amount: TL(200), kind: "income" }],
        },
      ],
    });
    expect(zero.days.flatMap((d) => d.events)).toEqual([]);
  });

  it("creates separate statement events for each card", () => {
    const other = { ...kk, accountId: "kk2", name: "Maximum" };
    const item2: PlannedItem = { ...netflix, id: "spotify", accountId: "kk2" };
    const result = forecast({ ...cardBase, items: [netflix, item2], cards: [kk, other] });
    expect(
      eventsOn(result, "2027-01-05")
        .map((e) => e.itemId)
        .sort(),
    ).toEqual(["card:kk2:2027-01-05", "card:kk:2027-01-05"]);
  });

  it("validates card inputs", () => {
    expect(() => forecast({ ...cardBase, cards: [kk, kk] })).toThrow(ForecastError);
    expect(() =>
      forecast({ ...cardBase, cards: [{ ...kk, cycle: { statementDay: 32, dueDay: 5 } }] }),
    ).toThrow(/kesim/);
    const bad = { id: "x", name: "X", date: "2026-12-01", amount: -5 };
    expect(() => forecast({ ...cardBase, cards: [{ ...kk, charges: [bad] }] })).toThrow(
      ForecastError,
    );
    const ok = { id: "x", name: "X", date: "2026-12-01", amount: 5 };
    expect(() => forecast({ ...cardBase, cards: [{ ...kk, charges: [ok, ok] }] })).toThrow(
      /iki işlem/,
    );
  });
});
