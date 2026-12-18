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

describe("aylık dönem (D=15)", () => {
  const spec: RangeSpec = { kind: "monthly", day: 15 };

  it("periodAt: 14, 15 ve 16. günler ile sonraki ayın 15'i", () => {
    expect(periodAt(spec, "2026-12-14")).toEqual({ start: "2026-11-15", end: "2026-12-14" });
    expect(periodAt(spec, "2026-12-15")).toEqual({ start: "2026-12-15", end: "2027-01-14" });
    expect(periodAt(spec, "2026-12-16")).toEqual({ start: "2026-12-15", end: "2027-01-14" });
    expect(periodAt(spec, "2027-01-15")).toEqual({ start: "2027-01-15", end: "2027-02-14" });
  });

  it("shiftPeriod: +1, -1, 0 ve yıl geçişinde +12", () => {
    const dec = periodAt(spec, "2026-12-15");
    expect(shiftPeriod(spec, dec, 0)).toEqual({ start: "2026-12-15", end: "2027-01-14" });
    expect(shiftPeriod(spec, dec, 1)).toEqual({ start: "2027-01-15", end: "2027-02-14" });
    expect(shiftPeriod(spec, dec, -1)).toEqual({ start: "2026-11-15", end: "2026-12-14" });
    expect(shiftPeriod(spec, dec, 12)).toEqual({ start: "2027-12-15", end: "2028-01-14" });
    expect(shiftPeriod(spec, dec, -12)).toEqual({ start: "2025-12-15", end: "2026-01-14" });
  });

  it("ardışık aylık dönemler gün paylaşmaz", () => {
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

describe("aylık dönem (D=31 sıkıştırma)", () => {
  const spec: RangeSpec = { kind: "monthly", day: 31 };

  it("Şubat ve artık yıl 2028-02-29 sıkıştırması", () => {
    expect(periodAt(spec, "2027-01-31")).toEqual({ start: "2027-01-31", end: "2027-02-27" });
    expect(periodAt(spec, "2027-02-27")).toEqual({ start: "2027-01-31", end: "2027-02-27" });
    expect(periodAt(spec, "2027-02-28")).toEqual({ start: "2027-02-28", end: "2027-03-30" });

    expect(periodAt(spec, "2028-01-31")).toEqual({ start: "2028-01-31", end: "2028-02-28" });
    expect(periodAt(spec, "2028-02-28")).toEqual({ start: "2028-01-31", end: "2028-02-28" });
    expect(periodAt(spec, "2028-02-29")).toEqual({ start: "2028-02-29", end: "2028-03-30" });
  });

  it("Mart'tan geri ve Şubat'tan ileri kaydırınca D=31 korunur", () => {
    const mar = periodAt(spec, "2027-03-31");
    expect(mar).toEqual({ start: "2027-03-31", end: "2027-04-29" });

    const feb = shiftPeriod(spec, mar, -1);
    expect(feb).toEqual({ start: "2027-02-28", end: "2027-03-30" });
    expect(shiftPeriod(spec, feb, 1)).toEqual({ start: "2027-03-31", end: "2027-04-29" });
    expect(shiftPeriod(spec, feb, -1)).toEqual({ start: "2027-01-31", end: "2027-02-27" });
    expect(shiftPeriod(spec, feb, 12)).toEqual({ start: "2028-02-29", end: "2028-03-30" });
  });

  it("D=31 ile ardışık dönemler gün paylaşmaz", () => {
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

describe("aylık dönem (D=1)", () => {
  const spec: RangeSpec = { kind: "monthly", day: 1 };

  it("ayın 1'inden son gününe", () => {
    const jan = periodAt(spec, "2027-01-01");
    expect(jan).toEqual({ start: "2027-01-01", end: "2027-01-31" });
    expect(periodAt(spec, "2027-01-31")).toEqual(jan);
    expect(periodAt(spec, "2027-02-01")).toEqual({ start: "2027-02-01", end: "2027-02-28" });
    expect(shiftPeriod(spec, jan, -1)).toEqual({ start: "2026-12-01", end: "2026-12-31" });
    expect(periodLength(jan)).toBe(31);
  });
});

describe("aylık dönem sınırları", () => {
  it("D=15 ile 14 Ocak dönemin sonu, 15 Ocak yeni dönemin başlangıcıdır", () => {
    const spec: RangeSpec = { kind: "monthly", day: 15 };
    expect(periodAt(spec, "2026-12-18")).toEqual({ start: "2026-12-15", end: "2027-01-14" });
    expect(periodAt(spec, "2027-01-14")).toEqual({ start: "2026-12-15", end: "2027-01-14" });
    expect(periodAt(spec, "2027-01-15")).toEqual({ start: "2027-01-15", end: "2027-02-14" });
  });

  it("D=1 ile Aralık dönemi takvim ayını kapsar", () => {
    const spec: RangeSpec = { kind: "monthly", day: 1 };
    expect(periodAt(spec, "2026-12-18")).toEqual({ start: "2026-12-01", end: "2026-12-31" });
  });

  it("D=31 ile Şubat dönemi 28 Şubat'ta başlar", () => {
    const spec: RangeSpec = { kind: "monthly", day: 31 };
    expect(periodAt(spec, "2027-01-31")).toEqual({ start: "2027-01-31", end: "2027-02-27" });
    expect(periodAt(spec, "2027-02-28")).toEqual({ start: "2027-02-28", end: "2027-03-30" });
  });

  it("D=30 ile Ocak dönemi 27 Şubat'ta biter", () => {
    const spec: RangeSpec = { kind: "monthly", day: 30 };
    expect(periodAt(spec, "2027-02-10")).toEqual({ start: "2027-01-30", end: "2027-02-27" });
  });

  it("D=29 ile artık yılda Şubat dönemi 29 Şubat'ta başlar", () => {
    const spec: RangeSpec = { kind: "monthly", day: 29 };
    expect(periodAt(spec, "2028-02-10")).toEqual({ start: "2028-01-29", end: "2028-02-28" });
    expect(periodAt(spec, "2028-02-29")).toEqual({ start: "2028-02-29", end: "2028-03-28" });
  });

  it("ardışık aylık dönemler boşluk bırakmaz ve çakışmaz", () => {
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

describe("iki haftalık dönem (biweekly)", () => {
  const spec: RangeSpec = { kind: "biweekly", anchor: "2027-01-15" };

  it("dayanak gelecekteyken önceki tarihler (negatif k)", () => {
    const pPrev = periodAt(spec, "2027-01-14");
    expect(pPrev).toEqual({ start: "2027-01-01", end: "2027-01-14" });
    expect(periodAt(spec, "2027-01-01")).toEqual(pPrev);
    expect(periodAt(spec, "2026-12-31")).toEqual({ start: "2026-12-18", end: "2026-12-31" });
    expect(periodAt(spec, "2027-01-15")).toEqual({ start: "2027-01-15", end: "2027-01-28" });
    expect(periodAt(spec, "2027-01-29")).toEqual({ start: "2027-01-29", end: "2027-02-11" });
  });

  it("uzunluk 14, çakışma yok ve kaydırma çalışır", () => {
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

describe("özel aralık (custom)", () => {
  it("ters start/end düzeltilir, kaydırma değiştirmez, uzunluk dahildir", () => {
    const spec: RangeSpec = { kind: "custom", start: "2026-12-20", end: "2026-12-10" };
    const p = periodAt(spec, "2027-05-01");
    expect(p).toEqual({ start: "2026-12-10", end: "2026-12-20" });
    expect(shiftPeriod(spec, p, 1)).toEqual(p);
    expect(shiftPeriod(spec, p, -3)).toEqual(p);
    expect(shiftPeriod(spec, p, 0)).toEqual(p);
    expect(periodLength(p)).toBe(11);
    expect(periodDays(p)).toHaveLength(11);
  });

  it("tek günlük özel aralık uzunluğu 1", () => {
    const spec: RangeSpec = { kind: "custom", start: "2026-12-18", end: "2026-12-18" };
    const p = periodAt(spec, "2026-12-01");
    expect(periodLength(p)).toBe(1);
    expect(periodDays(p)).toEqual(["2026-12-18"]);
  });
});

describe("doğrulama (RangeError)", () => {
  it.each([0, 32, -5, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "geçersiz aylık gün %s hata verir",
    (day) => {
      const spec: RangeSpec = { kind: "monthly", day };
      expect(() => periodAt(spec, "2026-12-18")).toThrow(RangeError);
      expect(() => shiftPeriod(spec, { start: "2026-12-15", end: "2027-01-15" }, 1)).toThrow(
        RangeError,
      );
    },
  );

  it("geçersiz tarihler RangeError fırlatır", () => {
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

  it("bugünü ortalayan dönem: geçmiş akışlar + tahmin günleri, değişken gider sayılır", () => {
    const period = { start: "2026-12-15", end: "2026-12-20" };
    const past: PastFlow[] = [
      { date: "2026-12-14", kind: "income", amount: 999_000 }, // dönem öncesi → dışarıda
      { date: "2026-12-15", kind: "income", amount: 500_000 },
      { date: "2026-12-17", kind: "expense", amount: 120_000 },
      { date: "2026-12-18", kind: "income", amount: 777_000 }, // bugün → yok sayılır
      { date: "2026-12-19", kind: "expense", amount: 888_000 }, // bugünden sonra → yok sayılır
    ];
    const days: ForecastDay[] = [
      makeDay("2026-12-18", 40_000, { income: 100_000, expense: -50_000, variable: -10_000 }),
      makeDay("2026-12-19", -30_000, { expense: -60_000, variable: -10_000 }),
      makeDay("2026-12-20", 20_000, { income: 70_000, expense: -10_000, variable: -10_000 }),
      makeDay("2026-12-21", -500_000, { expense: -520_000 }), // dönem dışı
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

  it("tamamen geçmiş dönem: closing ve lowest null, beyondHorizon false", () => {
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

  it("tahmin ufkunun ötesine taşan dönem: beyondHorizon true, closing null", () => {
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

  it("boş tahmin listesinde bitiş >= bugün ise beyondHorizon true", () => {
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

  it("firstNegative ilk eksi günü, lowest en derin dibi seçer", () => {
    const period = { start: "2026-12-18", end: "2026-12-22" };
    const days: ForecastDay[] = [
      makeDay("2026-12-18", 10_000),
      makeDay("2026-12-19", -5_000, { expense: -15_000 }),
      makeDay("2026-12-20", 20_000, { income: 25_000 }),
      makeDay("2026-12-21", -40_000, { expense: -60_000 }),
      makeDay("2026-12-22", -40_000), // eşit dip → ilk gün (21'i) korunur
    ];

    const summary = summarizePeriod(period, days, [], TODAY);
    expect(summary.firstNegative).toBe("2026-12-19");
    expect(summary.lowest).toEqual({ date: "2026-12-21", closing: -40_000 });
    expect(summary.closing).toBe(-40_000);
    expect(summary.beyondHorizon).toBe(false);
  });

  it("sıfır giderli tahmin gününde -0 üretmez", () => {
    const days = [makeDay("2026-12-18", 10_000)];
    const summary = summarizePeriod({ start: "2026-12-18", end: "2026-12-18" }, days, [], TODAY);
    expect(Object.is(summary.expense, 0)).toBe(true);
    expect(Object.is(summary.net, 0)).toBe(true);
  });
});
