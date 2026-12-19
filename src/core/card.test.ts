import { describe, expect, it } from "vitest";
import {
  CardError,
  chargeSchedule,
  debtDueFrom,
  groupStatements,
  nthStatementAfter,
  statementFor,
  validateCharge,
  validateCycle,
  type CardCharge,
  type CardCycle,
} from "./card";
import { splitInstallments } from "./money";

const TL = (lira: number) => lira * 100;

// Closing day 15, due day 25, with no weekend adjustment.
const ayIci: CardCycle = { statementDay: 15, dueDay: 25, weekend: "none" };
// Closing day 20, due on the fifth of the following month.
const ertesiAy: CardCycle = { statementDay: 20, dueDay: 5, weekend: "none" };

describe("statementFor", () => {
  it("includes purchases through the closing day in that month's statement", () => {
    expect(statementFor(ayIci, "2027-01-15")).toEqual({ closing: "2027-01-15", due: "2027-01-25" });
  });

  it("assigns purchases after closing to the next statement", () => {
    expect(statementFor(ayIci, "2027-01-16")).toEqual({ closing: "2027-02-15", due: "2027-02-25" });
  });

  it("rolls into the next year when the due day precedes the closing day", () => {
    expect(statementFor(ertesiAy, "2026-12-10")).toEqual({
      closing: "2026-12-20",
      due: "2027-01-05",
    });
    expect(statementFor(ertesiAy, "2026-12-25")).toEqual({
      closing: "2027-01-20",
      due: "2027-02-05",
    });
  });

  it("uses the following month when the due and closing days match", () => {
    const cycle: CardCycle = { statementDay: 10, dueDay: 10, weekend: "none" };
    expect(statementFor(cycle, "2027-03-01")).toEqual({ closing: "2027-03-10", due: "2027-04-10" });
  });

  it("clamps a closing day of 31 to the end of February, including leap years", () => {
    const cycle: CardCycle = { statementDay: 31, dueDay: 10, weekend: "none" };
    expect(statementFor(cycle, "2027-02-10").closing).toBe("2027-02-28");
    expect(statementFor(cycle, "2028-02-10").closing).toBe("2028-02-29");
    expect(statementFor(cycle, "2027-02-28")).toEqual({ closing: "2027-02-28", due: "2027-03-10" });
    expect(statementFor(cycle, "2027-03-01").closing).toBe("2027-03-31");
    expect(statementFor(cycle, "2027-04-30").closing).toBe("2027-04-30");
  });

  it("clamps a due day of 30 to the end of February", () => {
    const cycle: CardCycle = { statementDay: 10, dueDay: 30, weekend: "none" };
    expect(statementFor(cycle, "2027-02-05")).toEqual({ closing: "2027-02-10", due: "2027-02-28" });
    expect(statementFor(cycle, "2028-02-05").due).toBe("2028-02-29");
  });

  it("moves to the next month when the clamped due date equals the closing date", () => {
    const cycle: CardCycle = { statementDay: 31, dueDay: 30, weekend: "none" };
    expect(statementFor(cycle, "2027-02-05")).toEqual({ closing: "2027-02-28", due: "2027-03-30" });
    expect(statementFor(cycle, "2027-01-05")).toEqual({ closing: "2027-01-31", due: "2027-02-28" });
  });

  it("defaults to the following Monday for weekend due dates", () => {
    // 2027-01-10 is a Sunday.
    const cycle: CardCycle = { statementDay: 20, dueDay: 10 };
    expect(statementFor(cycle, "2026-12-15")).toEqual({
      closing: "2026-12-20",
      due: "2027-01-11",
    });
  });

  it("moves weekends to Friday with before and leaves them unchanged with none", () => {
    const pazar = { statementDay: 20, dueDay: 10 };
    expect(statementFor({ ...pazar, weekend: "before" }, "2026-12-15").due).toBe("2027-01-08");
    expect(statementFor({ ...pazar, weekend: "none" }, "2026-12-15").due).toBe("2027-01-10");
    // 2027-01-30 is a Saturday.
    const cumartesi = { statementDay: 20, dueDay: 30 };
    expect(statementFor({ ...cumartesi, weekend: "after" }, "2027-01-05").due).toBe("2027-02-01");
    expect(statementFor({ ...cumartesi, weekend: "before" }, "2027-01-05").due).toBe("2027-01-29");
  });

  it("shifting the due date leaves the purchase on the same statement", () => {
    const cycle: CardCycle = { statementDay: 20, dueDay: 10, weekend: "after" };
    expect(statementFor(cycle, "2026-12-20").closing).toBe("2026-12-20");
    expect(statementFor(cycle, "2026-12-21").closing).toBe("2027-01-20");
  });

  it("rejects an invalid statement cycle", () => {
    expect(() => statementFor({ statementDay: 0, dueDay: 5 }, "2027-01-01")).toThrow(CardError);
  });
});

describe("nthStatementAfter", () => {
  it("matches statementFor when n is zero", () => {
    expect(nthStatementAfter(ayIci, "2026-11-20", 0)).toEqual(statementFor(ayIci, "2026-11-20"));
  });

  it("advances n statements across the year boundary", () => {
    expect(nthStatementAfter(ayIci, "2026-11-20", 2)).toEqual({
      closing: "2027-02-15",
      due: "2027-02-25",
    });
  });

  it("rejects a negative or fractional n", () => {
    expect(() => nthStatementAfter(ayIci, "2027-01-01", -1)).toThrow(CardError);
    expect(() => nthStatementAfter(ayIci, "2027-01-01", 1.5)).toThrow(CardError);
  });
});

describe("chargeSchedule", () => {
  it("defaults to a single charge", () => {
    const charge: CardCharge = { id: "a", name: "Market", date: "2027-01-10", amount: TL(500) };
    expect(chargeSchedule(ayIci, charge)).toEqual([
      {
        chargeId: "a",
        name: "Market",
        index: 1,
        count: 1,
        amount: TL(500),
        sourceDate: "2027-01-10",
        statement: { closing: "2027-01-15", due: "2027-01-25" },
      },
    ]);
  });

  it("spreads 12 installments across statements and puts the remainder in the last one", () => {
    const charge: CardCharge = {
      id: "tv",
      name: "Televizyon",
      date: "2027-01-10",
      amount: 100001,
      installments: 12,
    };
    const lines = chargeSchedule(ayIci, charge);
    expect(lines.map((l) => l.amount)).toEqual(splitInstallments(100001, 12));
    expect(lines[0]?.amount).toBe(8333);
    expect(lines[11]?.amount).toBe(8338);
    expect(lines.map((l) => l.index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(lines[0]?.statement.closing).toBe("2027-01-15");
    expect(lines[11]?.statement.closing).toBe("2027-12-15");
    expect(lines.reduce((sum, l) => sum + l.amount, 0)).toBe(100001);
  });

  it("treats refunds as negative debt", () => {
    const refund: CardCharge = {
      id: "r",
      name: "İade",
      date: "2027-01-10",
      amount: TL(300),
      kind: "income",
      installments: 2,
    };
    expect(chargeSchedule(ayIci, refund).map((l) => l.amount)).toEqual([-TL(150), -TL(150)]);
  });

  it("avoids negative zero for a zero amount", () => {
    const zero: CardCharge = {
      id: "z",
      name: "Sıfır",
      date: "2027-01-10",
      amount: 0,
      kind: "income",
    };
    expect(Object.is(chargeSchedule(ayIci, zero)[0]?.amount, 0)).toBe(true);
  });

  it("rejects an invalid transaction", () => {
    expect(() =>
      chargeSchedule(ayIci, {
        id: "x",
        name: "X",
        date: "2027-01-10",
        amount: 1,
        installments: 49,
      }),
    ).toThrow(CardError);
  });
});

describe("groupStatements and debtDueFrom", () => {
  const charges: CardCharge[] = [
    { id: "tel", name: "Telefon", date: "2027-01-20", amount: TL(3000), installments: 3 },
    { id: "kahve", name: "Kahve", date: "2027-01-05", amount: TL(100) },
    { id: "iade", name: "İade", date: "2027-02-01", amount: TL(50), kind: "income" },
  ];

  it("groups charges by statement and sorts by due date", () => {
    const groups = groupStatements(ayIci, charges);
    expect(groups.map((g) => [g.statement.due, g.total])).toEqual([
      ["2027-01-25", TL(100)],
      ["2027-02-25", TL(1000) - TL(50)],
      ["2027-03-25", TL(1000)],
      ["2027-04-25", TL(1000)],
    ]);
    expect(groups[1]?.lines.map((l) => l.chargeId)).toEqual(["tel", "iade"]);
  });

  it("returns an empty result for empty input", () => {
    expect(groupStatements(ayIci, [])).toEqual([]);
  });

  it("sums debt due on or after from", () => {
    expect(debtDueFrom(ayIci, charges, "2027-01-25")).toBe(TL(100) + TL(3000) - TL(50));
    expect(debtDueFrom(ayIci, charges, "2027-01-26")).toBe(TL(3000) - TL(50));
    expect(debtDueFrom(ayIci, charges, "2027-04-26")).toBe(0);
  });

  it("rejects an invalid date", () => {
    expect(() => debtDueFrom(ayIci, charges, "2027-02-30")).toThrow(CardError);
  });
});

describe("validation", () => {
  it("returns no issues for a valid cycle", () => {
    expect(validateCycle({ statementDay: 1, dueDay: 31, weekend: "before" })).toEqual([]);
  });

  it("requires an integer day from 1 to 31", () => {
    expect(validateCycle({ statementDay: 0, dueDay: 32 })).toHaveLength(2);
    expect(validateCycle({ statementDay: 1.5, dueDay: 5 })).toHaveLength(1);
    expect(validateCycle({ statementDay: Number.NaN, dueDay: 5 })).toHaveLength(1);
  });

  it("requires a supported weekend adjustment", () => {
    expect(
      validateCycle({ statementDay: 1, dueDay: 5, weekend: "x" as unknown as "none" }),
    ).toHaveLength(1);
  });

  it("requires an integer installment count from 1 to 48", () => {
    const charge: CardCharge = { id: "a", name: "A", date: "2027-01-10", amount: TL(1) };
    expect(validateCharge(charge)).toEqual([]);
    expect(validateCharge({ ...charge, installments: 48 })).toEqual([]);
    expect(validateCharge({ ...charge, installments: 0 })).toHaveLength(1);
    expect(validateCharge({ ...charge, installments: 49 })).toHaveLength(1);
    expect(validateCharge({ ...charge, installments: 2.5 })).toHaveLength(1);
  });

  it("validates the date, amount, and kind", () => {
    const charge: CardCharge = { id: "a", name: "", date: "2027-13-01", amount: -1 };
    const errors = validateCharge({ ...charge, kind: "x" as unknown as "income" });
    expect(errors).toHaveLength(3);
    expect(errors[0]).toContain("a:");
    expect(validateCharge({ ...charge, date: "2027-01-01", amount: 1.5 })).toHaveLength(1);
  });
});
