import { describe, expect, it } from "vitest";
import { filterAmountInput } from "./amountFilter";

describe("filterAmountInput", () => {
  it("ondalık virgülü korur", () => {
    expect(filterAmountInput("1250,50")).toBe("1250,50");
  });

  it("binlik noktayı ve ondalık virgülü korur", () => {
    expect(filterAmountInput("1.250,50")).toBe("1.250,50");
  });

  it("yalnızca harflerden oluşan girdiyi temizler", () => {
    expect(filterAmountInput("abc")).toBe("");
  });

  it("rakamların arasındaki harfleri siler", () => {
    expect(filterAmountInput("12a3b")).toBe("123");
  });

  it("para birimini ve boşlukları siler", () => {
    expect(filterAmountInput("₺ 1.250,50 TL")).toBe("1.250,50");
  });

  it("üs gösterimindeki harfi siler", () => {
    expect(filterAmountInput("1e5")).toBe("15");
  });

  it("varsayılan olarak eksi işaretini siler", () => {
    expect(filterAmountInput("-300")).toBe("300");
  });

  it("izin verildiğinde baştaki eksi işaretini korur", () => {
    expect(filterAmountInput("-300", { negative: true })).toBe("-300");
  });

  it("baştaki Unicode eksi işaretini ASCII eksiye dönüştürür", () => {
    expect(filterAmountInput("−1.250,50", { negative: true })).toBe("-1.250,50");
  });

  it("baştaki karakter dışındaki eksi işaretlerini siler", () => {
    expect(filterAmountInput("12-3-", { negative: true })).toBe("123");
  });
});
