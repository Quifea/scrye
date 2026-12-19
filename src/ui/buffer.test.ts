import { describe, expect, it } from "vitest";
import type { ForecastDay, IsoDate, Kurus } from "@/core";
import { belowBuffer, bufferAlert } from "./buffer";

/** Only the closing balance matters for this fixture. */
function day(date: IsoDate, closing: Kurus): ForecastDay {
  return { date, opening: closing, income: 0, expense: 0, variable: 0, closing, events: [] };
}

const THRESHOLD = 1_000_000; // TRY 10,000

describe("belowBuffer", () => {
  it("counts a closing balance below the threshold", () => {
    expect(belowBuffer(999_999, THRESHOLD)).toBe(true);
  });

  it("excludes a closing balance equal to the threshold", () => {
    expect(belowBuffer(THRESHOLD, THRESHOLD)).toBe(false);
  });

  it("counts a negative balance below a positive threshold", () => {
    expect(belowBuffer(-500, THRESHOLD)).toBe(true);
  });

  it("excludes all closing balances when the threshold is disabled", () => {
    expect(belowBuffer(-1, undefined)).toBe(false);
    expect(belowBuffer(-1, 0)).toBe(false);
    expect(belowBuffer(-1, -100)).toBe(false);
  });
});

describe("bufferAlert", () => {
  it("disables alerts when the threshold is undefined", () => {
    const alert = bufferAlert([day("2026-12-18", 0)], undefined);
    expect(alert.firstBelow).toBeNull();
    expect(alert.daysBelow).toBe(0);
    expect(alert.monthsBelow.size).toBe(0);
  });

  it("disables alerts when the threshold is zero", () => {
    const alert = bufferAlert([day("2026-12-18", -1)], 0);
    expect(alert.firstBelow).toBeNull();
    expect(alert.daysBelow).toBe(0);
    expect(alert.monthsBelow.size).toBe(0);
  });

  it("disables alerts when the threshold is negative", () => {
    const alert = bufferAlert([day("2026-12-18", -1)], -500);
    expect(alert.firstBelow).toBeNull();
    expect(alert.daysBelow).toBe(0);
    expect(alert.monthsBelow.size).toBe(0);
  });

  it("excludes a closing balance equal to the threshold", () => {
    const alert = bufferAlert([day("2026-12-18", THRESHOLD)], THRESHOLD);
    expect(alert.firstBelow).toBeNull();
    expect(alert.daysBelow).toBe(0);
    expect(alert.monthsBelow.size).toBe(0);
  });

  it("returns the first day below the threshold and the total number of days below it", () => {
    const days = [
      day("2026-12-18", 2_000_000),
      day("2026-12-19", 900_000),
      day("2026-12-20", 500_000),
      day("2026-12-21", THRESHOLD),
      day("2026-12-22", -250_000),
    ];
    const alert = bufferAlert(days, THRESHOLD);
    expect(alert.firstBelow).toBe("2026-12-19");
    expect(alert.daysBelow).toBe(3);
  });

  it("returns an empty alert when the balance stays at or above the threshold", () => {
    const days = [day("2026-12-18", 2_000_000), day("2026-12-19", 1_500_000)];
    const alert = bufferAlert(days, THRESHOLD);
    expect(alert.firstBelow).toBeNull();
    expect(alert.daysBelow).toBe(0);
    expect(alert.monthsBelow.size).toBe(0);
  });

  it("keeps the first day below the threshold in each month across a year boundary", () => {
    const days = [
      day("2026-12-20", 900_000),
      day("2026-12-25", 400_000),
      day("2027-01-02", 800_000),
      day("2027-01-03", 100_000),
    ];
    const alert = bufferAlert(days, THRESHOLD);
    expect(alert.firstBelow).toBe("2026-12-20");
    expect(alert.daysBelow).toBe(4);
    expect([...alert.monthsBelow.entries()]).toEqual([
      ["2026-12", "2026-12-20"],
      ["2027-01", "2027-01-02"],
    ]);
  });

  it("returns an empty alert for an empty list of days", () => {
    const alert = bufferAlert([], THRESHOLD);
    expect(alert.firstBelow).toBeNull();
    expect(alert.daysBelow).toBe(0);
    expect(alert.monthsBelow.size).toBe(0);
  });
});
