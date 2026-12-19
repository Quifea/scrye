import { describe, expect, it } from "vitest";
import { reconcileDiff, reconcileDraft } from "./reconcile";

const DATE = "2026-12-18";
const NOTE = "Banka mutabakatı";

describe("reconcileDiff", () => {
  it("Returns the difference between actual and recorded balances", () => {
    expect(reconcileDiff(1_000_000, 1_250_000)).toBe(250_000);
    expect(reconcileDiff(1_000_000, 750_000)).toBe(-250_000);
  });

  it("Preserves the sign when both balances are negative", () => {
    expect(reconcileDiff(-500_000, -300_000)).toBe(200_000);
    expect(reconcileDiff(-300_000, -500_000)).toBe(-200_000);
  });
});

describe("reconcileDraft", () => {
  it("Omits adjustments when balances match", () => {
    expect(reconcileDraft(1_000_000, 1_000_000, DATE, NOTE)).toBeNull();
  });

  it("Creates income for the difference when the bank balance is higher", () => {
    expect(reconcileDraft(1_000_000, 1_250_000, DATE, NOTE)).toEqual({
      date: DATE,
      kind: "income",
      amount: 250_000,
      note: NOTE,
    });
  });

  it("Creates an expense for the difference when the bank balance is lower", () => {
    expect(reconcileDraft(1_000_000, 750_000, DATE, NOTE)).toEqual({
      date: DATE,
      kind: "expense",
      amount: 250_000,
      note: NOTE,
    });
  });

  it("Uses the difference's sign when both balances are negative", () => {
    expect(reconcileDraft(-500_000, -300_000, DATE, NOTE)).toEqual({
      date: DATE,
      kind: "income",
      amount: 200_000,
      note: NOTE,
    });
    expect(reconcileDraft(-300_000, -500_000, DATE, NOTE)).toEqual({
      date: DATE,
      kind: "expense",
      amount: 200_000,
      note: NOTE,
    });
  });

  it("Creates income when the app balance is negative and the bank balance is positive", () => {
    expect(reconcileDraft(-250_000, 250_000, DATE, NOTE)).toEqual({
      date: DATE,
      kind: "income",
      amount: 500_000,
      note: NOTE,
    });
  });

  it("Throws RangeError for a noninteger balance", () => {
    expect(() => reconcileDraft(1_000_000.5, 1_000_000, DATE, NOTE)).toThrow(RangeError);
    expect(() => reconcileDraft(1_000_000, 1.5, DATE, NOTE)).toThrow(RangeError);
  });

  it("Throws RangeError for a NaN balance", () => {
    expect(() => reconcileDraft(Number.NaN, 1_000_000, DATE, NOTE)).toThrow(RangeError);
    expect(() => reconcileDraft(1_000_000, Number.NaN, DATE, NOTE)).toThrow(RangeError);
  });

  it("Preserves the date and note", () => {
    const draft = reconcileDraft(0, 12_345, "2027-01-05", "  Elle yazıldı  ");
    expect(draft?.date).toBe("2027-01-05");
    expect(draft?.note).toBe("  Elle yazıldı  ");
  });
});
