import { describe, expect, it } from "vitest";
import type { Forecast, ForecastDay } from "@/core";
import { mirrorOf, mirrorPath } from "./mirror";

function day(date: string, closing: number): ForecastDay {
  return { date, opening: 0, income: 0, expense: 0, variable: 0, closing, events: [] };
}

function forecast(closings: number[]): Forecast {
  const days = closings.map((c, i) => day(`2026-12-${String(14 + i).padStart(2, "0")}`, c));
  return {
    today: "2026-12-14",
    days,
    overdue: [],
    firstNegativeDay: null,
    lowest: { date: days[0]!.date, balance: closings[0]! },
    months: [],
  };
}

describe("mirrorOf", () => {
  it("en düşük günü ve ilk eksi günü bulur", () => {
    const m = mirrorOf(forecast([500, 300, -100, -200, 50]), 30)!;
    expect(m.points).toEqual([500, 300, -100, -200, 50]);
    expect(m.low).toEqual({ date: "2026-12-17", balance: -200, index: 3 });
    expect(m.firstNegative).toEqual({ date: "2026-12-16", index: 2 });
    expect(m.end).toBe("2026-12-18");
  });

  it("pencereyi gün sayısıyla keser; eksi yoksa null", () => {
    const m = mirrorOf(forecast([500, 400, 300, -1]), 3)!;
    expect(m.points).toHaveLength(3);
    expect(m.firstNegative).toBeNull();
    expect(m.low.balance).toBe(300);
  });

  it("eşit en düşüklerde ilkini alır", () => {
    expect(mirrorOf(forecast([100, 50, 50]))!.low.index).toBe(1);
  });

  it("gün yoksa null", () => {
    expect(mirrorOf({ ...forecast([1]), days: [] })).toBeNull();
  });
});

describe("mirrorPath", () => {
  it("basamaklı yol çizer, sıfır çizgisini verir", () => {
    const p = mirrorPath([100, -100], 10, 20, 0);
    expect(p.line).toBe("M0 0 H10 V20");
    expect(p.zeroY).toBe(10);
  });

  it("sıfır aralık dışındaysa zeroY null; düz çizgi ortada", () => {
    const flat = mirrorPath([5, 5, 5], 20, 10);
    expect(flat.zeroY).toBeNull();
    expect(flat.line).toBe("M0 5 H10 V5 H20 V5");
    expect(mirrorPath([10, 20], 10, 10).zeroY).toBeNull();
  });
});
