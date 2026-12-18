import { describe, expect, it } from "vitest";
import type { ScryeData, Transaction } from "@/storage";
import { overspendFor, overspendNoticeMonth } from "./OverspendCard";

const tx = (date: string, amount: number, category = "Market"): Transaction => ({
  id: `${date}-${amount}`,
  date,
  kind: "expense",
  amount,
  category,
});

const data = (transactions: Transaction[]): ScryeData => ({
  initialized: true,
  config: { version: 1, lang: "tr", currency: "TRY" },
  accounts: [],
  items: [],
  transactions,
  issues: [],
  brokenFiles: [],
  skippedFiles: [],
  readOnly: false,
  needsMigration: false,
});

describe("overspendNoticeMonth", () => {
  it("ayın son 3 günü bu ay, sonraki ayın ilk 7 günü önceki ay, arası yok", () => {
    expect(overspendNoticeMonth("2026-12-29")).toBe("2026-12");
    expect(overspendNoticeMonth("2027-01-03")).toBe("2026-12");
    expect(overspendNoticeMonth("2027-01-08")).toBeNull();
    expect(overspendNoticeMonth("2026-12-18")).toBeNull();
  });
});

describe("overspendFor", () => {
  const d = data([
    tx("2026-09-10", 100_000),
    tx("2026-10-10", 100_000),
    tx("2026-11-10", 100_000),
    tx("2026-12-05", 200_000),
  ]);
  it("bu ay ortasında boş, son günlerde dolu; gelecek ay hep boş", () => {
    expect(overspendFor(d, "2026-12", "2026-12-18")).toEqual([]);
    expect(overspendFor(d, "2026-12", "2026-12-30")[0]).toMatchObject({
      category: "Market",
      over: 100_000,
    });
    expect(overspendFor(d, "2027-01", "2026-12-30")).toEqual([]);
  });
  it("kapanmış ay her zaman hesaplanır", () => {
    expect(overspendFor(d, "2026-12", "2027-02-20")).toHaveLength(1);
  });
});
