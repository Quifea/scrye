import { describe, expect, it } from "vitest";
import { addDays, endOfMonth } from "./date";
import {
  RecurrenceError,
  expand,
  nextOccurrences,
  nominalDates,
  shiftForWeekend,
  validateRule,
  type RecurrenceRule,
} from "./recurrence";

// Reference weekdays: Sun 2026-11-01, Sat 2026-08-01, Fri 2026-12-11, Tue 2028-02-29.
const dates = (rule: RecurrenceRule, from: string, to: string) =>
  expand(rule, from, to).map((o) => o.date);

describe("specific days of the month", () => {
  it("the 1st, 5th, and 6th", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-12-01", monthDays: [1, 5, 6] };
    expect(dates(rule, "2026-12-01", "2027-01-31")).toEqual([
      "2026-12-01",
      "2026-12-05",
      "2026-12-06",
      "2027-01-01",
      "2027-01-05",
      "2027-01-06",
    ]);
  });

  it("sorts days regardless of input order", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-12-01", monthDays: [6, 1, 5] };
    expect(dates(rule, "2026-12-01", "2026-12-31")).toEqual([
      "2026-12-01",
      "2026-12-05",
      "2026-12-06",
    ]);
  });

  it("skips days before the start date", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-12-05", monthDays: [1, 5, 6] };
    expect(dates(rule, "2026-11-01", "2026-12-31")).toEqual(["2026-12-05", "2026-12-06"]);
  });

  it("defaults to the day of the start date", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-10-17" };
    expect(dates(rule, "2026-10-01", "2027-01-31")).toEqual([
      "2026-10-17",
      "2026-11-17",
      "2026-12-17",
      "2027-01-17",
    ]);
  });

  it("last day of the month", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-01", monthDays: ["last"] };
    expect(dates(rule, "2026-01-01", "2026-04-30")).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
    ]);
    expect(dates(rule, "2028-02-01", "2028-02-29")).toEqual(["2028-02-29"]);
  });
});

describe("months without a 31st", () => {
  it("clamps to the last day by default", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-31" };
    expect(dates(rule, "2026-01-01", "2026-06-30")).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
      "2026-05-31",
      "2026-06-30",
    ]);
  });

  it("includes February 29 in a leap year", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2028-01-31" };
    expect(dates(rule, "2028-02-01", "2028-03-31")).toEqual(["2028-02-29", "2028-03-31"]);
  });

  it("skips the month with skip", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-31", missingDay: "skip" };
    expect(dates(rule, "2026-01-01", "2026-06-30")).toEqual([
      "2026-01-31",
      "2026-03-31",
      "2026-05-31",
    ]);
  });

  it("merges two dates that resolve to the same day", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-01", monthDays: [30, "last"] };
    expect(dates(rule, "2026-01-01", "2026-04-30")).toEqual([
      "2026-01-30",
      "2026-01-31",
      "2026-02-28",
      "2026-03-30",
      "2026-03-31",
      "2026-04-30",
    ]);
  });

  it("clamps February 29 to February 28 or skips it in non-leap years", () => {
    const clamp: RecurrenceRule = { freq: "monthly", start: "2026-01-29" };
    expect(dates(clamp, "2026-02-01", "2026-02-28")).toEqual(["2026-02-28"]);
    const skip: RecurrenceRule = { ...clamp, missingDay: "skip" };
    expect(dates(skip, "2026-02-01", "2026-02-28")).toEqual([]);
    expect(dates(skip, "2028-02-01", "2028-02-29")).toEqual(["2028-02-29"]);
  });

  it("clamps to the 31st or the end of the month over three years", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-31" };
    const result = dates(rule, "2026-01-01", "2028-12-31");
    expect(result).toHaveLength(36);
    for (const date of result) expect(date).toBe(endOfMonth(date));
  });
});

describe("specific weekdays", () => {
  it("Mondays and Thursdays", () => {
    const rule: RecurrenceRule = { freq: "weekly", start: "2026-12-11", weekdays: [1, 4] };
    expect(dates(rule, "2026-12-01", "2026-12-31")).toEqual([
      "2026-12-14",
      "2026-12-17",
      "2026-12-21",
      "2026-12-24",
      "2026-12-28",
      "2026-12-31",
    ]);
  });

  it("defaults to the weekday of the start date", () => {
    const rule: RecurrenceRule = { freq: "weekly", start: "2026-12-11" };
    expect(dates(rule, "2026-12-01", "2026-12-31")).toEqual([
      "2026-12-11",
      "2026-12-18",
      "2026-12-25",
    ]);
  });

  it("repeats every two weeks across a year boundary", () => {
    const rule: RecurrenceRule = { freq: "weekly", start: "2026-12-14", interval: 2 };
    expect(dates(rule, "2026-12-01", "2027-01-31")).toEqual([
      "2026-12-14",
      "2026-12-28",
      "2027-01-11",
      "2027-01-25",
    ]);
  });

  it("skips weekdays before the start date in the first week of a biweekly rule", () => {
    // Starting on Wednesday skips Monday of the first week. The interval starts that week.
    const rule: RecurrenceRule = {
      freq: "weekly",
      start: "2026-12-16",
      interval: 2,
      weekdays: [1, 5],
    };
    expect(dates(rule, "2026-12-01", "2027-01-10")).toEqual([
      "2026-12-18",
      "2026-12-28",
      "2027-01-01",
    ]);
  });
});

describe("monthly and yearly intervals", () => {
  it("every three months", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-15", interval: 3 };
    expect(dates(rule, "2026-01-01", "2027-01-31")).toEqual([
      "2026-01-15",
      "2026-04-15",
      "2026-07-15",
      "2026-10-15",
      "2027-01-15",
    ]);
  });

  it("every year", () => {
    const rule: RecurrenceRule = { freq: "yearly", start: "2026-03-10" };
    expect(dates(rule, "2026-01-01", "2028-12-31")).toEqual([
      "2026-03-10",
      "2027-03-10",
      "2028-03-10",
    ]);
  });

  it("yearly rule starting on February 29", () => {
    const clamp: RecurrenceRule = { freq: "yearly", start: "2028-02-29" };
    expect(dates(clamp, "2028-01-01", "2032-12-31")).toEqual([
      "2028-02-29",
      "2029-02-28",
      "2030-02-28",
      "2031-02-28",
      "2032-02-29",
    ]);
    const skip: RecurrenceRule = { ...clamp, missingDay: "skip" };
    expect(dates(skip, "2028-01-01", "2032-12-31")).toEqual(["2028-02-29", "2032-02-29"]);
  });

  it("every two years", () => {
    const rule: RecurrenceRule = { freq: "yearly", start: "2026-06-01", interval: 2 };
    expect(dates(rule, "2026-01-01", "2031-12-31")).toEqual([
      "2026-06-01",
      "2028-06-01",
      "2030-06-01",
    ]);
  });

  it("one-time occurrence", () => {
    const rule: RecurrenceRule = { freq: "once", start: "2026-12-20" };
    expect(dates(rule, "2026-12-01", "2026-12-31")).toEqual(["2026-12-20"]);
    expect(dates(rule, "2027-01-01", "2027-12-31")).toEqual([]);
  });
});

describe("start, end, and count", () => {
  it("includes the end date", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-05", end: "2026-04-05" };
    expect(dates(rule, "2026-01-01", "2026-12-31")).toEqual([
      "2026-01-05",
      "2026-02-05",
      "2026-03-05",
      "2026-04-05",
    ]);
  });

  it("produces no future occurrences after the rule ends", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2025-01-05", end: "2025-12-31" };
    expect(dates(rule, "2026-12-11", "2027-12-31")).toEqual([]);
  });

  it("limits occurrences to 12 installments", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-12-15", count: 12 };
    const result = dates(rule, "2026-01-01", "2030-12-31");
    expect(result).toHaveLength(12);
    expect(result[0]).toBe("2026-12-15");
    expect(result[11]).toBe("2027-11-15");
  });

  it("counts earlier occurrences outside the window", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-15", count: 12 };
    expect(dates(rule, "2026-12-01", "2027-12-31")).toEqual(["2026-12-15"]);
  });

  it("counts individual days for rules with multiple days", () => {
    const rule: RecurrenceRule = {
      freq: "monthly",
      start: "2026-12-01",
      monthDays: [1, 15],
      count: 3,
    };
    expect(dates(rule, "2026-12-01", "2027-12-31")).toEqual([
      "2026-12-01",
      "2026-12-15",
      "2027-01-01",
    ]);
  });

  it("includes skipped occurrences in the count, like RRULE COUNT", () => {
    const rule: RecurrenceRule = {
      freq: "monthly",
      start: "2026-12-15",
      count: 3,
      exceptions: [{ date: "2027-01-15", skip: true }],
    };
    expect(dates(rule, "2026-01-01", "2027-12-31")).toEqual(["2026-12-15", "2027-02-15"]);
  });

  it("returns no occurrences for a reversed window", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-01-01" };
    expect(dates(rule, "2026-12-31", "2026-01-01")).toEqual([]);
  });
});

describe("weekend adjustment", () => {
  it("shiftForWeekend", () => {
    expect(shiftForWeekend("2026-11-01", "before")).toBe("2026-10-30"); // Sunday to Friday
    expect(shiftForWeekend("2026-11-01", "after")).toBe("2026-11-02"); // Sunday to Monday
    expect(shiftForWeekend("2026-08-01", "before")).toBe("2026-07-31"); // Saturday to Friday
    expect(shiftForWeekend("2026-08-01", "after")).toBe("2026-08-03"); // Saturday to Monday
    expect(shiftForWeekend("2026-11-01", "none")).toBe("2026-11-01");
    expect(shiftForWeekend("2026-12-11", "after")).toBe("2026-12-11"); // Friday is unchanged.
  });

  it("moves a Sunday on the first to Friday of the previous month", () => {
    const rule: RecurrenceRule = {
      freq: "monthly",
      start: "2026-10-01",
      monthDays: [1],
      weekend: "before",
    };
    const october = expand(rule, "2026-10-01", "2026-10-31");
    expect(october.map((o) => [o.nominal, o.date, o.moved])).toEqual([
      ["2026-10-01", "2026-10-01", false],
      ["2026-11-01", "2026-10-30", true],
    ]);
    expect(dates(rule, "2026-11-01", "2026-11-30")).toEqual([]);
  });

  it("moves a Sunday on the first to the following Monday", () => {
    const rule: RecurrenceRule = {
      freq: "monthly",
      start: "2026-10-01",
      monthDays: [1],
      weekend: "after",
    };
    expect(dates(rule, "2026-11-01", "2026-11-30")).toEqual(["2026-11-02"]);
  });

  it("includes shifts into the window and excludes shifts out of it", () => {
    // Sundays 2027-01-31 and 2027-02-28 move to the following Mondays.
    const rule: RecurrenceRule = {
      freq: "monthly",
      start: "2026-12-31",
      monthDays: ["last"],
      weekend: "after",
    };
    expect(dates(rule, "2027-02-01", "2027-02-28")).toEqual(["2027-02-01"]);
    expect(dates(rule, "2027-03-01", "2027-03-31")).toEqual(["2027-03-01", "2027-03-31"]);
  });

  it("shifts across the year boundary", () => {
    // Saturday 2028-01-01 moves to Friday 2027-12-31.
    const rule: RecurrenceRule = { freq: "yearly", start: "2027-01-01", weekend: "before" };
    expect(dates(rule, "2027-12-01", "2027-12-31")).toEqual(["2027-12-31"]);
  });
});

describe("one-time exceptions", () => {
  const base: RecurrenceRule = { freq: "monthly", start: "2026-12-05" };

  it("skips an occurrence", () => {
    const rule = { ...base, exceptions: [{ date: "2027-01-05", skip: true }] };
    expect(dates(rule, "2026-12-01", "2027-02-28")).toEqual(["2026-12-05", "2027-02-05"]);
  });

  it("overrides the amount", () => {
    const rule = { ...base, exceptions: [{ date: "2027-01-05", amount: 99900 }] };
    const result = expand(rule, "2026-12-01", "2027-02-28");
    expect(result.map((o) => o.amount)).toEqual([undefined, 99900, undefined]);
  });

  it("changes the date while keeping the nominal date as the identity", () => {
    const rule = { ...base, exceptions: [{ date: "2027-01-05", moveTo: "2027-01-09" }] };
    const result = expand(rule, "2027-01-01", "2027-01-31");
    expect(result).toEqual([{ index: 1, nominal: "2027-01-05", date: "2027-01-09", moved: true }]);
  });

  it("manual rescheduling overrides the weekend rule", () => {
    // Saturday 2026-12-05 shifts to Monday. An explicit move to Saturday 12-12 stays there.
    const rule: RecurrenceRule = {
      ...base,
      weekend: "after",
      exceptions: [{ date: "2027-01-05", moveTo: "2026-12-12" }],
    };
    expect(dates(rule, "2026-12-01", "2026-12-31")).toEqual(["2026-12-07", "2026-12-12"]);
  });

  it("includes an occurrence moved forward from a distant nominal date", () => {
    const rule = { ...base, exceptions: [{ date: "2027-06-05", moveTo: "2026-12-20" }] };
    expect(dates(rule, "2026-12-01", "2026-12-31")).toEqual(["2026-12-05", "2026-12-20"]);
    expect(dates(rule, "2027-06-01", "2027-06-30")).toEqual([]);
  });

  it("excludes an occurrence moved outside the window", () => {
    const rule = { ...base, exceptions: [{ date: "2026-12-05", moveTo: "2027-03-01" }] };
    expect(dates(rule, "2026-12-01", "2026-12-31")).toEqual([]);
  });
});

describe("window consistency", () => {
  const rules: RecurrenceRule[] = [
    { freq: "monthly", start: "2026-01-31", monthDays: [1, 15, "last"], weekend: "before" },
    { freq: "weekly", start: "2026-02-03", weekdays: [1, 3, 6, 7], weekend: "after", interval: 3 },
    { freq: "yearly", start: "2024-02-29", weekend: "after" },
    {
      freq: "monthly",
      start: "2026-03-31",
      interval: 2,
      missingDay: "skip",
      count: 9,
      weekend: "before",
    },
  ];

  it.each(rules.map((rule, i) => [i, rule] as const))(
    "rule %i: split windows match a single window",
    (_, rule) => {
      const whole = expand(rule, "2026-01-01", "2028-12-31");
      let pieces: ReturnType<typeof expand> = [];
      let from = "2026-01-01";
      for (const step of [1, 6, 13, 30, 31, 45, 2, 90, 200]) {
        const to = addDays(from, step);
        pieces = pieces.concat(expand(rule, from, to));
        from = addDays(to, 1);
      }
      pieces = pieces.concat(expand(rule, from, "2028-12-31"));
      expect(pieces).toEqual(whole);
    },
  );

  it("produces unique nominal dates in ascending order", () => {
    for (const rule of rules) {
      let previous = "";
      let n = 0;
      for (const date of nominalDates(rule)) {
        expect(date > previous).toBe(true);
        previous = date;
        if (++n > 200) break;
      }
    }
  });
});

describe("nextOccurrences", () => {
  it("returns the next five dates", () => {
    const rule: RecurrenceRule = { freq: "weekly", start: "2026-01-01", weekdays: [1, 4] };
    expect(nextOccurrences(rule, "2026-12-11", 5).map((o) => o.date)).toEqual([
      "2026-12-14",
      "2026-12-17",
      "2026-12-21",
      "2026-12-24",
      "2026-12-28",
    ]);
  });

  it("returns fewer dates when the rule ends", () => {
    const rule: RecurrenceRule = { freq: "monthly", start: "2026-12-01", count: 2 };
    expect(nextOccurrences(rule, "2026-12-01", 5).map((o) => o.date)).toEqual([
      "2026-12-01",
      "2027-01-01",
    ]);
  });

  it("sorts a rescheduled occurrence into the results", () => {
    const rule: RecurrenceRule = {
      freq: "monthly",
      start: "2026-12-05",
      exceptions: [{ date: "2027-12-05", moveTo: "2026-12-06" }],
    };
    expect(nextOccurrences(rule, "2026-12-01", 3).map((o) => o.date)).toEqual([
      "2026-12-05",
      "2026-12-06",
      "2027-01-05",
    ]);
  });

  it("returns an empty list for invalid n", () => {
    expect(nextOccurrences({ freq: "monthly", start: "2026-12-01" }, "2026-12-01", 0)).toEqual([]);
  });
});

describe("validation", () => {
  it("accepts a valid rule", () => {
    expect(validateRule({ freq: "monthly", start: "2026-12-01", monthDays: [1, "last"] })).toEqual(
      [],
    );
  });

  it.each<[string, RecurrenceRule]>([
    ["tarih", { freq: "monthly", start: "2026-02-30" }],
    ["bitiş", { freq: "monthly", start: "2026-12-01", end: "2026-11-01" }],
    ["aralık", { freq: "monthly", start: "2026-12-01", interval: 0 }],
    ["sayı", { freq: "monthly", start: "2026-12-01", count: 1.5 }],
    ["ay günü", { freq: "monthly", start: "2026-12-01", monthDays: [32] }],
    ["boş ay günü", { freq: "monthly", start: "2026-12-01", monthDays: [] }],
    ["hafta günü", { freq: "weekly", start: "2026-12-01", weekdays: [0 as 1] }],
    ["yanlış tür alanı", { freq: "monthly", start: "2026-12-01", weekdays: [1] }],
    ["tür", { freq: "daily" as "once", start: "2026-12-01" }],
    [
      "çift istisna",
      {
        freq: "monthly",
        start: "2026-12-01",
        exceptions: [
          { date: "2027-01-01", skip: true },
          { date: "2027-01-01", amount: 5 },
        ],
      },
    ],
  ])("error: %s", (_, rule) => {
    expect(validateRule(rule).length).toBeGreaterThan(0);
    expect(() => expand(rule, "2026-01-01", "2027-12-31")).toThrow(RecurrenceError);
  });
});
