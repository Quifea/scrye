import { describe, expect, it } from "vitest";
import {
  MoneyError,
  formatMoney,
  formatMoneyText,
  parseMoney,
  parseMoneyLenient,
  splitInstallments,
  sumMoney,
} from "./money";

describe("parseMoney", () => {
  it.each([
    ["12500.00", 1250000],
    ["12500", 1250000],
    ["12500.5", 1250050],
    ["0.01", 1],
    ["0.10", 10],
    ["-3.5", -350],
    ["-0.00", 0],
    ["007.20", 720],
    ["  42.00 ", 4200],
  ])("%s → %d minor units", (text, expected) => {
    expect(parseMoney(text)).toBe(expected);
  });

  it("avoids floating-point rounding errors", () => {
    expect(parseMoney("0.10") + parseMoney("0.20")).toBe(parseMoney("0.30"));
    // parseFloat("1.15") * 100 would produce 114.99999999999999.
    expect(parseMoney("1.15")).toBe(115);
    expect(parseMoney("4.35")).toBe(435);
  });

  it.each(["", "abc", "1,50", "1.234", "12.500,00", "1e5", "+5", "1.", ".5", "1 000", "NaN"])(
    "rejects invalid text: %j",
    (text) => {
      expect(() => parseMoney(text)).toThrow(MoneyError);
    },
  );

  it("rejects amounts beyond the safe integer range", () => {
    expect(() => parseMoney("999999999999999999.00")).toThrow(MoneyError);
  });
});

describe("parseMoneyLenient", () => {
  it.each([
    ["15000.00", 1_500_000],
    ["15000", 1_500_000],
    ["1.50", 150],
    ["1.5", 150],
    ["15.000,00", 1_500_000],
    ["15000,00", 1_500_000],
    ["15000,5", 1_500_050],
    ["15.000", 1_500_000],
    ["1.500", 150_000],
    ["1.234.567,89", 123_456_789],
    ["1.234.567", 123_456_700],
    ["-12.345,67", -1_234_567],
    ["-1.500", -150_000],
    [" 0,01 ", 1],
  ])("%s → %d minor units", (text, expected) => {
    expect(parseMoneyLenient(text)).toBe(expected);
  });

  it.each([
    "",
    "abc",
    "1,500.00",
    "1,234",
    "1.5000",
    "15.00,00",
    "1.2345,00",
    "1234.567",
    "1.500.",
    ",5",
    "1,",
    "1,234,567",
    "+5",
    "1 500,00",
  ])("rejects %s", (text) => {
    expect(() => parseMoneyLenient(text)).toThrow(MoneyError);
  });

  it("preserves the meaning of canonical amounts", () => {
    for (const value of [0, 1, 99, 150, 150_000, 123456789, -1, -98765]) {
      expect(parseMoneyLenient(formatMoneyText(value))).toBe(value);
    }
  });
});

describe("formatMoneyText", () => {
  it.each([
    [1250000, "12500.00"],
    [1, "0.01"],
    [10, "0.10"],
    [0, "0.00"],
    [-350, "-3.50"],
    [-5, "-0.05"],
  ])("%d → %s", (kurus, text) => {
    expect(formatMoneyText(kurus)).toBe(text);
  });

  it("round-trips with parseMoney", () => {
    for (const value of [0, 1, 99, 100, 123456789, -1, -100, -98765]) {
      expect(parseMoney(formatMoneyText(value))).toBe(value);
    }
  });

  it("rejects non-integer amounts", () => {
    expect(() => formatMoneyText(1.5)).toThrow(MoneyError);
  });
});

describe("formatMoney", () => {
  it("formats in tr-TR", () => {
    const text = formatMoney(1250050);
    expect(text).toContain("12.500,50");
    expect(text).toContain("₺");
  });

  it("formats a negative amount", () => {
    expect(formatMoney(-350)).toContain("3,50");
    expect(formatMoney(-350)).toMatch(/-|−/);
  });

  it("preserves minor units in large amounts", () => {
    expect(formatMoney(9007199254740991)).toContain("90.071.992.547.409,91");
  });

  it("formats en-GB with a leading symbol and comma grouping", () => {
    expect(formatMoney(1_500_000, "TRY", "en-GB")).toBe("₺15,000.00");
    expect(formatMoney(-350, "TRY", "en-GB")).toMatch(/^[-−]₺3\.50$/);
  });
});

describe("sumMoney", () => {
  it("sums amounts", () => {
    expect(sumMoney([100, -50, 25])).toBe(75);
    expect(sumMoney([])).toBe(0);
  });

  it("detects overflow", () => {
    expect(() => sumMoney([Number.MAX_SAFE_INTEGER, 1])).toThrow(MoneyError);
  });
});

describe("splitInstallments", () => {
  it("splits evenly", () => {
    expect(splitInstallments(120000, 12)).toEqual(Array(12).fill(10000));
  });

  it("adds the remainder to the last installment", () => {
    expect(splitInstallments(1000, 3)).toEqual([333, 333, 334]);
    expect(splitInstallments(100001, 2)).toEqual([50000, 50001]);
  });

  it("preserves the total", () => {
    for (const total of [1, 7, 999, 100000, 1234567]) {
      for (const count of [1, 2, 3, 6, 7, 9, 12, 24, 36]) {
        const parts = splitInstallments(total, count);
        expect(parts).toHaveLength(count);
        expect(sumMoney(parts)).toBe(total);
      }
    }
  });

  it("produces zero-valued initial installments when the count exceeds the amount", () => {
    expect(splitInstallments(2, 3)).toEqual([0, 0, 2]);
  });

  it("preserves negative totals", () => {
    expect(sumMoney(splitInstallments(-1000, 3))).toBe(-1000);
  });

  it.each([0, -1, 1.5, Number.NaN])("invalid installment count: %s", (count) => {
    expect(() => splitInstallments(1000, count)).toThrow(MoneyError);
  });
});
