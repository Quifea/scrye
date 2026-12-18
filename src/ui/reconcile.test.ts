import { describe, expect, it } from "vitest";
import { reconcileDiff, reconcileDraft } from "./reconcile";

const DATE = "2026-12-18";
const NOTE = "Banka mutabakatı";

describe("reconcileDiff", () => {
  it("gerçek bakiye ile uygulama bakiyesinin farkını verir", () => {
    expect(reconcileDiff(1_000_000, 1_250_000)).toBe(250_000);
    expect(reconcileDiff(1_000_000, 750_000)).toBe(-250_000);
  });

  it("iki bakiye de eksiyken işaretli fark verir", () => {
    expect(reconcileDiff(-500_000, -300_000)).toBe(200_000);
    expect(reconcileDiff(-300_000, -500_000)).toBe(-200_000);
  });
});

describe("reconcileDraft", () => {
  it("bakiyeler eşitse düzeltme yok", () => {
    expect(reconcileDraft(1_000_000, 1_000_000, DATE, NOTE)).toBeNull();
  });

  it("banka yüksekse fark kadar gelir kaydı üretir", () => {
    expect(reconcileDraft(1_000_000, 1_250_000, DATE, NOTE)).toEqual({
      date: DATE,
      kind: "income",
      amount: 250_000,
      note: NOTE,
    });
  });

  it("banka düşükse fark kadar gider kaydı üretir", () => {
    expect(reconcileDraft(1_000_000, 750_000, DATE, NOTE)).toEqual({
      date: DATE,
      kind: "expense",
      amount: 250_000,
      note: NOTE,
    });
  });

  it("iki bakiye de eksiyken yönü farkın işaretinden alır", () => {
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

  it("uygulama eksiyken banka artıdaysa gelir kaydı üretir", () => {
    expect(reconcileDraft(-250_000, 250_000, DATE, NOTE)).toEqual({
      date: DATE,
      kind: "income",
      amount: 500_000,
      note: NOTE,
    });
  });

  it("tam sayı olmayan bakiye RangeError fırlatır", () => {
    expect(() => reconcileDraft(1_000_000.5, 1_000_000, DATE, NOTE)).toThrow(RangeError);
    expect(() => reconcileDraft(1_000_000, 1.5, DATE, NOTE)).toThrow(RangeError);
  });

  it("NaN bakiye RangeError fırlatır", () => {
    expect(() => reconcileDraft(Number.NaN, 1_000_000, DATE, NOTE)).toThrow(RangeError);
    expect(() => reconcileDraft(1_000_000, Number.NaN, DATE, NOTE)).toThrow(RangeError);
  });

  it("tarih ve notu olduğu gibi geçirir", () => {
    const draft = reconcileDraft(0, 12_345, "2027-01-05", "  Elle yazıldı  ");
    expect(draft?.date).toBe("2027-01-05");
    expect(draft?.note).toBe("  Elle yazıldı  ");
  });
});
