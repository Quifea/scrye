import { describe, expect, it } from "vitest";
import type { Kurus } from "@/core";
import type { Transaction } from "@/storage";
import { overspendDue, overspending } from "./overspend";

let seq = 0;

function tx(
  date: string,
  amount: Kurus,
  category?: string,
  extra: Partial<Transaction> = {},
): Transaction {
  return {
    id: `t${++seq}`,
    date,
    kind: "expense",
    amount,
    ...(category === undefined ? {} : { category }),
    ...extra,
  };
}

function income(date: string, amount: Kurus, category?: string): Transaction {
  return {
    id: `t${++seq}`,
    date,
    kind: "income",
    amount,
    ...(category === undefined ? {} : { category }),
  };
}

describe("overspending: budget", () => {
  it("Reports the category and its overage when spending exceeds the budget", () => {
    const result = overspending(
      [tx("2026-12-03", 60_000, "Market"), tx("2026-12-10", 70_000, "Market")],
      "2026-12",
      { budgets: { Market: 100_000 } },
    );
    expect(result).toEqual([
      {
        category: "Market",
        spent: 130_000,
        baseline: 100_000,
        basis: "budget",
        over: 30_000,
        ratio: 1.3,
      },
    ]);
  });

  it("Skips categories at or below budget", () => {
    expect(
      overspending([tx("2026-12-03", 99_999, "Market")], "2026-12", {
        budgets: { Market: 100_000 },
      }),
    ).toEqual([]);
    expect(
      overspending(
        [tx("2026-12-03", 50_000, "Market"), tx("2026-12-04", 50_000, "Market")],
        "2026-12",
        { budgets: { Market: 100_000 } },
      ),
    ).toEqual([]);
  });

  it("Matches budgets with Turkish case folding", () => {
    const buyuk = overspending([tx("2026-12-05", 150_000, "İÇECEK")], "2026-12", {
      budgets: { içecek: 100_000 },
    });
    expect(buyuk).toHaveLength(1);
    expect(buyuk[0]!.category).toBe("İÇECEK");
    expect(buyuk[0]!.baseline).toBe(100_000);

    const kucuk = overspending([tx("2026-12-05", 150_000, "içecek")], "2026-12", {
      budgets: { İçecek: 100_000 },
    });
    expect(kucuk).toHaveLength(1);
    expect(kucuk[0]!.category).toBe("içecek");
    expect(kucuk[0]!.baseline).toBe(100_000);

    const noktasiz = overspending([tx("2026-12-06", 120_000, "ıspanak")], "2026-12", {
      budgets: { Ispanak: 100_000 },
    });
    expect(noktasiz[0]!.category).toBe("ıspanak");
    expect(noktasiz[0]!.over).toBe(20_000);
  });

  it("Combines category spelling variants and keeps the first spelling", () => {
    const result = overspending(
      [tx("2026-12-03", 60_000, "Market"), tx("2026-12-11", 70_000, "market")],
      "2026-12",
      { budgets: { MARKET: 100_000 } },
    );
    expect(result).toHaveLength(1);
    expect(result[0]!.category).toBe("Market");
    expect(result[0]!.spent).toBe(130_000);
  });

  it("Prefers a configured budget to the historical average", () => {
    const result = overspending(
      [
        tx("2026-09-10", 500_000, "Market"),
        tx("2026-10-10", 500_000, "Market"),
        tx("2026-11-10", 500_000, "Market"),
        tx("2026-12-10", 150_000, "Market"),
      ],
      "2026-12",
      { budgets: { Market: 100_000 } },
    );
    expect(result).toEqual([
      {
        category: "Market",
        spent: 150_000,
        baseline: 100_000,
        basis: "budget",
        over: 50_000,
        ratio: 1.5,
      },
    ]);
  });

  it("Ignores budget overages below minOver", () => {
    const budgets = { Market: 100_000 };
    expect(overspending([tx("2026-12-03", 109_999, "Market")], "2026-12", { budgets })).toEqual([]);
    const result = overspending([tx("2026-12-03", 110_000, "Market")], "2026-12", { budgets });
    expect(result).toHaveLength(1);
    expect(result[0]!.over).toBe(10_000);
  });

  it("Applies a custom minOver to budget overages", () => {
    const budgets = { Market: 100_000 };
    expect(
      overspending([tx("2026-12-03", 100_499, "Market")], "2026-12", { budgets, minOver: 500 }),
    ).toEqual([]);
    const result = overspending([tx("2026-12-03", 100_500, "Market")], "2026-12", {
      budgets,
      minOver: 500,
    });
    expect(result[0]!.over).toBe(500);
  });
});

describe("overspending: historical average", () => {
  const ucluk = [
    tx("2026-09-10", 100_000, "Market"),
    tx("2026-10-10", 100_000, "Market"),
    tx("2026-11-10", 100_000, "Market"),
  ];

  it("Uses the preceding three months as the baseline", () => {
    const result = overspending([...ucluk, tx("2026-12-10", 130_000, "Market")], "2026-12");
    expect(result).toEqual([
      {
        category: "Market",
        spent: 130_000,
        baseline: 100_000,
        basis: "average",
        over: 30_000,
        ratio: 1.3,
      },
    ]);
  });

  it("Excludes zero-spend months from the divisor", () => {
    const result = overspending(
      [
        tx("2026-09-10", 50_000, "Market"),
        // October has no spending, leaving two months in the average.
        tx("2026-11-10", 150_000, "Market"),
        tx("2026-12-10", 130_000, "Market"),
      ],
      "2026-12",
    );
    expect(result[0]!.baseline).toBe(100_000);
    expect(result[0]!.over).toBe(30_000);
  });

  it("Requires at least minMonths with spending", () => {
    const tek = [tx("2026-11-10", 50_000, "Market"), tx("2026-12-10", 200_000, "Market")];
    expect(overspending(tek, "2026-12")).toEqual([]);

    const result = overspending(tek, "2026-12", { minMonths: 1 });
    expect(result[0]!.basis).toBe("average");
    expect(result[0]!.baseline).toBe(50_000);
  });

  it("Excludes months outside the lookback window", () => {
    const result = overspending(
      [
        tx("2026-08-10", 900_000, "Market"), // Outside the three-month window.
        tx("2026-09-10", 50_000, "Market"),
        tx("2026-12-10", 200_000, "Market"),
      ],
      "2026-12",
    );
    // Only one month has spending, below the required two.
    expect(result).toEqual([]);
  });

  it("Skips spending exactly at the 20% tolerance", () => {
    expect(overspending([...ucluk, tx("2026-12-10", 120_000, "Market")], "2026-12")).toEqual([]);

    const result = overspending([...ucluk, tx("2026-12-10", 120_001, "Market")], "2026-12");
    expect(result).toHaveLength(1);
    expect(result[0]!.over).toBe(20_001);
    expect(result[0]!.ratio).toBe(1.2);
  });

  it("Supports custom and zero tolerance", () => {
    expect(
      overspending([...ucluk, tx("2026-12-10", 150_000, "Market")], "2026-12", { tolerance: 0.5 }),
    ).toEqual([]);

    const yarim = overspending([...ucluk, tx("2026-12-10", 150_001, "Market")], "2026-12", {
      tolerance: 0.5,
    });
    expect(yarim[0]!.over).toBe(50_001);

    const sifir = overspending([...ucluk, tx("2026-12-10", 100_001, "Market")], "2026-12", {
      tolerance: 0,
      minOver: 0,
    });
    expect(sifir[0]!.over).toBe(1);
  });

  it("Rounds the baseline to a whole minor unit", () => {
    const result = overspending(
      [
        tx("2026-09-10", 100_001, "Market"),
        tx("2026-10-10", 100_002, "Market"),
        tx("2026-12-10", 130_000, "Market"),
      ],
      "2026-12",
    );
    // 200,003 / 2 rounds from 100,001.5 to 100,002.
    expect(result[0]!.baseline).toBe(100_002);
    expect(result[0]!.ratio).toBe(1.3);
  });

  it("Rounds the ratio to two decimal places", () => {
    const result = overspending([...ucluk, tx("2026-12-10", 133_333, "Market")], "2026-12");
    expect(result[0]!.ratio).toBe(1.33);
  });

  it("Applies minOver to the historical average", () => {
    expect(
      overspending([...ucluk, tx("2026-12-10", 105_000, "Market")], "2026-12", { tolerance: 0 }),
    ).toEqual([]);

    const result = overspending([...ucluk, tx("2026-12-10", 105_000, "Market")], "2026-12", {
      tolerance: 0,
      minOver: 0,
    });
    expect(result[0]!.over).toBe(5_000);
  });

  it("Allows months to narrow the lookback window", () => {
    const result = overspending(
      [
        tx("2026-09-10", 900_000, "Market"),
        tx("2026-11-10", 100_000, "Market"),
        tx("2026-12-10", 130_000, "Market"),
      ],
      "2026-12",
      { months: 1, minMonths: 1 },
    );
    expect(result[0]!.baseline).toBe(100_000);
  });
});

describe("overspending: eligible transactions", () => {
  it("Excludes scheduled item payments", () => {
    expect(
      overspending(
        [tx("2026-12-05", 1_200_000, "Kira", { itemId: "kira", planned: "2026-12-05" })],
        "2026-12",
        { budgets: { Kira: 100_000 } },
      ),
    ).toEqual([]);
  });

  it("Excludes installment purchases", () => {
    expect(
      overspending([tx("2026-12-05", 900_000, "Elektronik", { installments: 6 })], "2026-12", {
        budgets: { Elektronik: 100_000 },
      }),
    ).toEqual([]);
  });

  it("Excludes income", () => {
    expect(
      overspending([income("2026-12-01", 5_000_000, "Maaş")], "2026-12", {
        budgets: { Maaş: 100_000 },
      }),
    ).toEqual([]);
  });

  it("Excludes uncategorized expenses", () => {
    expect(
      overspending(
        [
          tx("2026-12-02", 500_000),
          tx("2026-12-03", 500_000, ""),
          tx("2026-12-04", 500_000, "   "),
        ],
        "2026-12",
        { budgets: { Market: 100_000 } },
      ),
    ).toEqual([]);
  });

  it("Excludes transactions outside the target month", () => {
    expect(
      overspending(
        [tx("2026-11-20", 130_000, "Market"), tx("2026-12-03", 50_000, "Market")],
        "2026-12",
        { budgets: { Market: 100_000 } },
      ),
    ).toEqual([]);
  });
});

describe("overspending: ordering and year boundaries", () => {
  it("Sorts by descending overage and breaks ties with Turkish alphabetical order", () => {
    const result = overspending(
      [
        tx("2026-12-03", 150_000, "Market"),
        tx("2026-12-04", 150_000, "Eğlence"),
        tx("2026-12-05", 110_000, "Ulaşım"),
      ],
      "2026-12",
      { budgets: { Market: 100_000, Eğlence: 100_000, Ulaşım: 80_000 } },
    );
    expect(result.map((r) => r.category)).toEqual(["Eğlence", "Market", "Ulaşım"]);
    expect(result.map((r) => r.over)).toEqual([50_000, 50_000, 30_000]);
  });

  it("Places the dotless i before the dotted i when overages tie", () => {
    const result = overspending(
      [tx("2026-12-03", 150_000, "Ispanak"), tx("2026-12-04", 150_000, "İçecek")],
      "2026-12",
      { budgets: { Ispanak: 100_000, İçecek: 100_000 } },
    );
    expect(result.map((r) => r.category)).toEqual(["Ispanak", "İçecek"]);
  });

  it("Looks back from January 2027 to October through December 2026", () => {
    const result = overspending(
      [
        tx("2026-09-10", 900_000, "Market"), // Outside the lookback window.
        tx("2026-10-10", 100_000, "Market"),
        tx("2026-11-10", 100_000, "Market"),
        tx("2026-12-10", 100_000, "Market"),
        tx("2027-01-10", 130_000, "Market"),
      ],
      "2027-01",
    );
    expect(result[0]!.baseline).toBe(100_000);
    expect(result[0]!.spent).toBe(130_000);
  });

  it("Excludes January 2027 when evaluating December 2026", () => {
    const result = overspending(
      [
        tx("2026-09-10", 100_000, "Market"),
        tx("2026-10-10", 100_000, "Market"),
        tx("2026-11-10", 100_000, "Market"),
        tx("2026-12-10", 130_000, "Market"),
        tx("2027-01-10", 900_000, "Market"),
      ],
      "2026-12",
    );
    expect(result[0]!.baseline).toBe(100_000);
  });
});

describe("overspending: validation", () => {
  it.each(["2026-13", "2026-00", "2026-1", "abc", "", "2026-12-01", "0000-01"])(
    "Throws RangeError for invalid month %s",
    (month) => {
      expect(() => overspending([], month)).toThrow(RangeError);
    },
  );
});

describe("overspendDue", () => {
  const cases: Array<[month: string, today: string, expected: boolean]> = [
    ["2026-12", "2026-12-28", false],
    ["2026-12", "2026-12-29", true],
    ["2026-12", "2026-12-30", true],
    ["2026-12", "2026-12-31", true],
    ["2026-12", "2027-01-01", true],
    ["2026-12", "2027-01-07", true],
    ["2026-12", "2027-01-08", false],
    ["2026-12", "2026-12-01", false],
    ["2026-12", "2026-11-30", false],
    ["2026-12", "2027-02-01", false],
    ["2026-11", "2026-11-27", false],
    ["2026-11", "2026-11-28", true],
    ["2026-11", "2026-12-07", true],
    ["2026-11", "2026-12-08", false],
    ["2027-02", "2027-02-25", false],
    ["2027-02", "2027-02-26", true],
    ["2027-02", "2027-03-07", true],
    ["2028-02", "2028-02-26", false],
    ["2028-02", "2028-02-27", true],
  ];

  it.each(cases)("Shows the warning for month %s on %s: %s", (month, today, expected) => {
    expect(overspendDue(month, today)).toBe(expected);
  });

  it("Throws RangeError for an invalid month", () => {
    expect(() => overspendDue("2026-13", "2026-12-29")).toThrow(RangeError);
  });
});
