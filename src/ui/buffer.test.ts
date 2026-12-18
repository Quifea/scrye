import { describe, expect, it } from "vitest";
import type { ForecastDay, IsoDate, Kurus } from "@/core";
import { belowBuffer, bufferAlert } from "./buffer";

/** Yalnız kapanışı önemseyen gün; diğer alanlar nötr. */
function day(date: IsoDate, closing: Kurus): ForecastDay {
  return { date, opening: closing, income: 0, expense: 0, variable: 0, closing, events: [] };
}

const THRESHOLD = 1_000_000; // 10.000 TL

describe("belowBuffer", () => {
  it("eşiğin altındaki kapanışı sayar", () => {
    expect(belowBuffer(999_999, THRESHOLD)).toBe(true);
  });

  it("eşiğe eşit kapanış altında değildir", () => {
    expect(belowBuffer(THRESHOLD, THRESHOLD)).toBe(false);
  });

  it("eksi bakiye pozitif eşiğin altındadır", () => {
    expect(belowBuffer(-500, THRESHOLD)).toBe(true);
  });

  it("eşik kapalıyken hiçbir kapanış altında değildir", () => {
    expect(belowBuffer(-1, undefined)).toBe(false);
    expect(belowBuffer(-1, 0)).toBe(false);
    expect(belowBuffer(-1, -100)).toBe(false);
  });
});

describe("bufferAlert", () => {
  it("eşik tanımsızsa özellik kapalı", () => {
    const alert = bufferAlert([day("2026-12-18", 0)], undefined);
    expect(alert.firstBelow).toBeNull();
    expect(alert.daysBelow).toBe(0);
    expect(alert.monthsBelow.size).toBe(0);
  });

  it("eşik sıfırsa özellik kapalı", () => {
    const alert = bufferAlert([day("2026-12-18", -1)], 0);
    expect(alert.firstBelow).toBeNull();
    expect(alert.daysBelow).toBe(0);
    expect(alert.monthsBelow.size).toBe(0);
  });

  it("eşik negatifse özellik kapalı", () => {
    const alert = bufferAlert([day("2026-12-18", -1)], -500);
    expect(alert.firstBelow).toBeNull();
    expect(alert.daysBelow).toBe(0);
    expect(alert.monthsBelow.size).toBe(0);
  });

  it("eşiğe eşit kapanış altında sayılmaz", () => {
    const alert = bufferAlert([day("2026-12-18", THRESHOLD)], THRESHOLD);
    expect(alert.firstBelow).toBeNull();
    expect(alert.daysBelow).toBe(0);
    expect(alert.monthsBelow.size).toBe(0);
  });

  it("ilk düşüş gününü ve toplam gün sayısını verir", () => {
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

  it("eşiğin altına hiç inmezse boş uyarı", () => {
    const days = [day("2026-12-18", 2_000_000), day("2026-12-19", 1_500_000)];
    const alert = bufferAlert(days, THRESHOLD);
    expect(alert.firstBelow).toBeNull();
    expect(alert.daysBelow).toBe(0);
    expect(alert.monthsBelow.size).toBe(0);
  });

  it("yıl sınırında ayları ayırır ve her ayın ilk düşüş gününü tutar", () => {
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

  it("boş gün listesinde boş uyarı", () => {
    const alert = bufferAlert([], THRESHOLD);
    expect(alert.firstBelow).toBeNull();
    expect(alert.daysBelow).toBe(0);
    expect(alert.monthsBelow.size).toBe(0);
  });
});
