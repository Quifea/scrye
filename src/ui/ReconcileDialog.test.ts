import { describe, expect, it } from "vitest";
import { setLang } from "@/i18n";
import { parseBalance } from "./ReconcileDialog";

describe("parseBalance", () => {
  it("parses positive, negative, and zero balances", () => {
    setLang("tr");
    expect(parseBalance("12.480,50")).toBe(1_248_050);
    expect(parseBalance("−300")).toBe(-30_000);
    expect(parseBalance("-1.250,5")).toBe(-125_050);
    expect(parseBalance("0")).toBe(0);
    expect(parseBalance("0,00")).toBe(0);
    expect(parseBalance(" 1 000 ")).toBe(100_000);
  });
  it("returns null for empty or invalid input", () => {
    expect(parseBalance("")).toBeNull();
    expect(parseBalance("abc")).toBeNull();
    expect(parseBalance("-")).toBeNull();
  });
});
