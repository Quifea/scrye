import { describe, expect, it } from "vitest";
import { filterAmountInput } from "./amountFilter";

describe("filterAmountInput", () => {
  it("keeps the decimal comma", () => {
    expect(filterAmountInput("1250,50")).toBe("1250,50");
  });

  it("keeps the grouping period and decimal comma", () => {
    expect(filterAmountInput("1.250,50")).toBe("1.250,50");
  });

  it("clears input containing only letters", () => {
    expect(filterAmountInput("abc")).toBe("");
  });

  it("removes letters between digits", () => {
    expect(filterAmountInput("12a3b")).toBe("123");
  });

  it("removes currency markers and spaces", () => {
    expect(filterAmountInput("₺ 1.250,50 TL")).toBe("1.250,50");
  });

  it("removes the exponent marker", () => {
    expect(filterAmountInput("1e5")).toBe("15");
  });

  it("removes the minus sign by default", () => {
    expect(filterAmountInput("-300")).toBe("300");
  });

  it("keeps an allowed leading minus sign", () => {
    expect(filterAmountInput("-300", { negative: true })).toBe("-300");
  });

  it("normalizes a leading Unicode minus sign to ASCII", () => {
    expect(filterAmountInput("−1.250,50", { negative: true })).toBe("-1.250,50");
  });

  it("removes minus signs after the first character", () => {
    expect(filterAmountInput("12-3-", { negative: true })).toBe("123");
  });
});
