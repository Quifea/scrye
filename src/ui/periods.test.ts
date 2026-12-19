import { describe, expect, it } from "vitest";
import { addDays, type ForecastDay, type IsoDate, type Kurus } from "@/core";
import {
  periodAt,
  periodDays,
  periodLength,
  shiftPeriod,
  summarizePeriod,
  type PastFlow,
  type RangeSpec,
} from "./periods";

function makeDay(
  date: IsoDate,
  closing: Kurus,
  {
    opening = 0,
    income = 0,
    expense = 0,
    variable = 0,
  }: Partial<Pick<ForecastDay, "opening" | "income" | "expense" | "variable">> = {},
): ForecastDay {
  return { date, opening, income, expense, variable, closing, events: [] };
}

describe("Monthly period starting on day 15", () => {
  const spec: RangeSpec = { kind: "monthly", day: 15 };

  it("Finds the period across days 14, 15, and 16 and the next month's start", () => {
    expect(periodAt(spec, "2026-12-14")).toEqual({ start: "2026-11-15", end: "2026-12-14" });
    expect(periodAt(spec, "2026-12-15")).toEqual({ start: "2026-12-15", end: "2027-01-14" });
    expect(periodAt(spec, "2026-12-16")).toEqual({ start: "2026-12-15", end: "2027-01-14" });
    expect(periodAt(spec, "2027-01-15")).toEqual({ start: "2027-01-15", end: "2027-02-14" });
  });

  it("Shifts forward, backward, and across years and supports a zero shift", () => {
    const dec = periodAt(spec, "2026-12-15");
    expect(shiftPeriod(spec, dec, 0)).toEqual({ start: "2026-12-15", end: "2027-01-14" });
    expect(shiftPeriod(spec, dec, 1)).toEqual({ start: "2027-01-15", end: "2027-02-14" });
    expect(shiftPeriod(spec, dec, -1)).toEqual({ start: "2026-11-15", end: "2026-12-14" });
    expect(shiftPeriod(spec, dec, 12)).toEqual({ start: "2027-12-15", end: "2028-01-14" });
    expect(shiftPeriod(spec, dec, -12)).toEqual({ start: "2025-12-15", end: "2026-01-14" });
  });

  it("Keeps consecutive monthly periods from overlapping", () => {
    let current = periodAt(spec, "2026-12-15");
    for (let i = 0; i < 12; i++) {
      const next = shiftPeriod(spec, current, 1);
      const currentDays = new Set(periodDays(current));
      const shared = periodDays(next).filter((d) => currentDays.has(d));
      expect(shared).toEqual([]);
      expect(next.start).toBe(addDays(current.end, 1));
      current = next;
    }
  });
});

describe("Monthly period with day 31 clamping", () => {
  const spec: RangeSpec = { kind: "monthly", day: 31 };

  it("Clamps the start in February in both common and leap years", () => {
    expect(periodAt(spec, "2027-01-31")).toEqual({ start: "2027-01-31", end: "2027-02-27" });
    expect(periodAt(spec, "2027-02-27")).toEqual({ start: "2027-01-31", end: "2027-02-27" });
    expect(periodAt(spec, "2027-02-28")).toEqual({ start: "2027-02-28", end: "2027-03-30" });

    expect(periodAt(spec, "2028-01-31")).toEqual({ start: "2028-01-31", end: "2028-02-28" });
    expect(periodAt(spec, "2028-02-28")).toEqual({ start: "2028-01-31", end: "2028-02-28" });
    expect(periodAt(spec, "2028-02-29")).toEqual({ start: "2028-02-29", end: "2028-03-30" });
  });

  it("Preserves day 31 when shifting between March and February", () => {
    const mar = periodAt(spec, "2027-03-31");
    expect(mar).toEqual({ start: "2027-03-31", end: "2027-04-29" });

    const feb = shiftPeriod(spec, mar, -1);
    expect(feb).toEqual({ start: "2027-02-28", end: "2027-03-30" });
    expect(shiftPeriod(spec, feb, 1)).toEqual({ start: "2027-03-31", end: "2027-04-29" });
    expect(shiftPeriod(spec, feb, -1)).toEqual({ start: "2027-01-31", end: "2027-02-27" });
    expect(shiftPeriod(spec, feb, 12)).toEqual({ start: "2028-02-29", end: "2028-03-30" });
  });

  it("Keeps consecutive periods from overlapping with day 31", () => {
    let current = periodAt(spec, "2027-01-31");
    for (let i = 0; i < 15; i++) {
      const next = shiftPeriod(spec, current, 1);
      const currentSet = new Set(periodDays(current));
      const shared = periodDays(next).filter((d) => currentSet.has(d));
      expect(shared).toEqual([]);
      current = next;
    }
  });
});

describe("Monthly period starting on day 1", () => {
  const spec: RangeSpec = { kind: "monthly", day: 1 };

  it("Spans the first through last days of the month", () => {
    const jan = periodAt(spec, "2027-01-01");
    expect(jan).toEqual({ start: "2027-01-01", end: "2027-01-31" });
    expect(periodAt(spec, "2027-01-31")).toEqual(jan);
    expect(periodAt(spec, "2027-02-01")).toEqual({ start: "2027-02-01", end: "2027-02-28" });
    expect(shiftPeriod(spec, jan, -1)).toEqual({ start: "2026-12-01", end: "2026-12-31" });
    expect(periodLength(jan)).toBe(31);
  });
});

describe("Monthly period boundaries", () => {
  it("Ends the period on January 14 and starts the next on January 15", () => {
    const spec: RangeSpec = { kind: "monthly", day: 15 };
    expect(periodAt(spec, "2026-12-18")).toEqual({ start: "2026-12-15", end: "2027-01-14" });
    expect(periodAt(spec, "2027-01-14")).toEqual({ start: "2026-12-15", end: "2027-01-14" });
    expect(periodAt(spec, "2027-01-15")).toEqual({ start: "2027-01-15", end: "2027-02-14" });
  });

  it("Covers the December calendar month when starting on day 1", () => {
    const spec: RangeSpec = { kind: "monthly", day: 1 };
    expect(periodAt(spec, "2026-12-18")).toEqual({ start: "2026-12-01", end: "2026-12-31" });
  });

  it("Starts on February 28 when day 31 is configured", () => {
    const spec: RangeSpec = { kind: "monthly", day: 31 };
    expect(periodAt(spec, "2027-01-31")).toEqual({ start: "2027-01-31", end: "2027-02-27" });
    expect(periodAt(spec, "2027-02-28")).toEqual({ start: "2027-02-28", end: "2027-03-30" });
  });

  it("Ends the January period on February 27 when day 30 is configured", () => {
    const spec: RangeSpec = { kind: "monthly", day: 30 };
    expect(periodAt(spec, "2027-02-10")).toEqual({ start: "2027-01-30", end: "2027-02-27" });
  });

  it("Starts on February 29 in a leap year when day 29 is configured", () => {
    const spec: RangeSpec = { kind: "monthly", day: 29 };
    expect(periodAt(spec, "2028-02-10")).toEqual({ start: "2028-01-29", end: "2028-02-28" });
    expect(periodAt(spec, "2028-02-29")).toEqual({ start: "2028-02-29", end: "2028-03-28" });
  });

  it("Keeps consecutive monthly periods contiguous and nonoverlapping", () => {
    for (const day of [1, 15, 28, 29, 30, 31]) {
      const spec: RangeSpec = { kind: "monthly", day };
      let previous = periodAt(spec, "2026-01-01");
      for (let i = 0; i < 36; i++) {
        const next = shiftPeriod(spec, previous, 1);
        expect(next.start).toBe(addDays(previous.end, 1));
        previous = next;
      }
    }
  });
});

describe("Biweekly periods", () => {
  const spec: RangeSpec = { kind: "biweekly", anchor: "2027-01-15" };

  it("Finds periods before the anchor date", () => {
    const pPrev = periodAt(spec, "2027-01-14");
    expect(pPrev).toEqual({ start: "2027-01-01", end: "2027-01-14" });
    expect(periodAt(spec, "2027-01-01")).toEqual(pPrev);
    expect(periodAt(spec, "2026-12-31")).toEqual({ start: "2026-12-18", end: "2026-12-31" });
    expect(periodAt(spec, "2027-01-15")).toEqual({ start: "2027-01-15", end: "2027-01-28" });
    expect(periodAt(spec, "2027-01-29")).toEqual({ start: "2027-01-29", end: "2027-02-11" });
  });

  it("Shifts between 14-day periods without overlaps", () => {
    const base = periodAt(spec, "2027-01-15");
    expect(periodLength(base)).toBe(14);
    expect(periodDays(base)).toHaveLength(14);
    expect(periodDays(base)[0]).toBe("2027-01-15");
    expect(periodDays(base).at(-1)).toBe("2027-01-28");

    const next = shiftPeriod(spec, base, 1);
    expect(next).toEqual({ start: "2027-01-29", end: "2027-02-11" });
    expect(addDays(base.end, 1)).toBe(next.start);

    expect(shiftPeriod(spec, base, -2)).toEqual({ start: "2026-12-18", end: "2026-12-31" });
    expect(shiftPeriod(spec, base, 0)).toEqual(base);
  });
});

describe("Custom periods", () => {
  it("Orders reversed bounds, ignores shifts, and counts both endpoints", () => {
    const spec: RangeSpec = { kind: "custom", start: "2026-12-20", end: "2026-12-10" };
    const p = periodAt(spec, "2027-05-01");
    expect(p).toEqual({ start: "2026-12-10", end: "2026-12-20" });
    expect(shiftPeriod(spec, p, 1)).toEqual(p);
    expect(shiftPeriod(spec, p, -3)).toEqual(p);
    expect(shiftPeriod(spec, p, 0)).toEqual(p);
    expect(periodLength(p)).toBe(11);
    expect(periodDays(p)).toHaveLength(11);
  });

  it("Counts a single-day period as one day", () => {
    const spec: RangeSpec = { kind: "custom", start: "2026-12-18", end: "2026-12-18" };
    const p = periodAt(spec, "2026-12-01");
    expect(periodLength(p)).toBe(1);
    expect(periodDays(p)).toEqual(["2026-12-18"]);
  });
});

describe("RangeError validation", () => {
  it.each([0, 32, -5, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "Rejects invalid monthly start day %s",
    (day) => {
      const spec: RangeSpec = { kind: "monthly", day };
      expect(() => periodAt(spec, "2026-12-18")).toThrow(RangeError);
      expect(() => shiftPeriod(spec, { start: "2026-12-15", end: "2027-01-15" }, 1)).toThrow(
        RangeError,
      );
    },
  );

  it("Throws RangeError for invalid dates", () => {
    const monthly: RangeSpec = { kind: "monthly", day: 15 };
    expect(() => periodAt(monthly, "2026-02-29")).toThrow(RangeError);
    expect(() => periodAt({ kind: "biweekly", anchor: "bad" }, "2026-12-18")).toThrow(RangeError);
    expect(() =>
      periodAt({ kind: "custom", start: "2026-13-01", end: "2026-12-18" }, "2026-12-18"),
    ).toThrow(RangeError);
    expect(() => shiftPeriod(monthly, { start: "2026-12-15", end: "2027-01-15" }, 1.5)).toThrow(
      RangeError,
    );
    expect(() => periodLength({ start: "2026-12-20", end: "2026-12-10" })).toThrow(RangeError);
    expect(() => periodDays({ start: "not-a-date", end: "2026-12-20" })).toThrow(RangeError);
    expect(() =>
      summarizePeriod({ start: "2026-12-10", end: "2026-12-20" }, [], [], "invalid"),
    ).toThrow(RangeError);
  });
});

describe("summarizePeriod", () => {
  const TODAY = "2026-12-18";

  it("Combines past and forecast cash flows, including variable expenses", () => {
    const period = { start: "2026-12-15", end: "2026-12-20" };
    const past: PastFlow[] = [
      { date: "2026-12-14", kind: "income", amount: 999_000 }, // Before the period.
      { date: "2026-12-15", kind: "income", amount: 500_000 },
      { date: "2026-12-17", kind: "expense", amount: 120_000 },
      { date: "2026-12-18", kind: "income", amount: 777_000 }, // Today comes from the forecast.
      { date: "2026-12-19", kind: "expense", amount: 888_000 }, // Forecast supplies this date.
    ];
    const days: ForecastDay[] = [
      makeDay("2026-12-18", 40_000, { income: 100_000, expense: -50_000, variable: -10_000 }),
      makeDay("2026-12-19", -30_000, { expense: -60_000, variable: -10_000 }),
      makeDay("2026-12-20", 20_000, { income: 70_000, expense: -10_000, variable: -10_000 }),
      makeDay("2026-12-21", -500_000, { expense: -520_000 }), // Outside the period.
    ];

    const summary = summarizePeriod(period, days, past, TODAY);
    expect(summary).toEqual({
      income: 500_000 + 100_000 + 70_000,
      expense: 120_000 + (50_000 + 10_000) + (60_000 + 10_000) + (10_000 + 10_000),
      net: 670_000 - 270_000,
      closing: 20_000,
      lowest: { date: "2026-12-19", closing: -30_000 },
      firstNegative: "2026-12-19",
      beyondHorizon: false,
    });
  });

  it("Omits forecast balances for a fully past period", () => {
    const period = { start: "2026-12-01", end: "2026-12-15" };
    const past: PastFlow[] = [
      { date: "2026-12-01", kind: "income", amount: 300_000 },
      { date: "2026-12-15", kind: "expense", amount: 100_000 },
    ];
    const days = [makeDay("2026-12-18", 200_000)];

    expect(summarizePeriod(period, days, past, TODAY)).toEqual({
      income: 300_000,
      expense: 100_000,
      net: 200_000,
      closing: null,
      lowest: null,
      firstNegative: null,
      beyondHorizon: false,
    });
    expect(summarizePeriod(period, [], past, TODAY).beyondHorizon).toBe(false);
  });

  it("Flags periods extending beyond the forecast and omits the closing balance", () => {
    const period = { start: "2026-12-18", end: "2026-12-25" };
    const days: ForecastDay[] = [
      makeDay("2026-12-18", 50_000, { income: 50_000 }),
      makeDay("2026-12-19", 40_000, { variable: -10_000 }),
    ];

    expect(summarizePeriod(period, days, [], TODAY)).toEqual({
      income: 50_000,
      expense: 10_000,
      net: 40_000,
      closing: null,
      lowest: { date: "2026-12-19", closing: 40_000 },
      firstNegative: null,
      beyondHorizon: true,
    });
  });

  it("Flags periods ending today or later when there are no forecast days", () => {
    expect(summarizePeriod({ start: "2026-12-15", end: "2026-12-18" }, [], [], TODAY)).toEqual({
      income: 0,
      expense: 0,
      net: 0,
      closing: null,
      lowest: null,
      firstNegative: null,
      beyondHorizon: true,
    });
  });

  it("Finds the first negative day and the lowest closing balance", () => {
    const period = { start: "2026-12-18", end: "2026-12-22" };
    const days: ForecastDay[] = [
      makeDay("2026-12-18", 10_000),
      makeDay("2026-12-19", -5_000, { expense: -15_000 }),
      makeDay("2026-12-20", 20_000, { income: 25_000 }),
      makeDay("2026-12-21", -40_000, { expense: -60_000 }),
      makeDay("2026-12-22", -40_000), // A tie keeps the earlier low on the 21st.
    ];

    const summary = summarizePeriod(period, days, [], TODAY);
    expect(summary.firstNegative).toBe("2026-12-19");
    expect(summary.lowest).toEqual({ date: "2026-12-21", closing: -40_000 });
    expect(summary.closing).toBe(-40_000);
    expect(summary.beyondHorizon).toBe(false);
  });

  it("Avoids negative zero on forecast days without expenses", () => {
    const days = [makeDay("2026-12-18", 10_000)];
    const summary = summarizePeriod({ start: "2026-12-18", end: "2026-12-18" }, days, [], TODAY);
    expect(Object.is(summary.expense, 0)).toBe(true);
    expect(Object.is(summary.net, 0)).toBe(true);
  });
});
