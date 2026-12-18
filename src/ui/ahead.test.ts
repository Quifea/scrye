import { describe, expect, it } from "vitest";
import type { Kurus } from "@/core";
import type { Account, RuleItem, ScryeData, Transaction } from "@/storage";
import { AHEAD_MONTHS, aheadHorizonDays, aheadMonths } from "./ahead";
import { buildForecast, currentBalance } from "./model";

const TODAY = "2026-12-18";
const NAKIT: Account = {
  id: "nakit",
  name: "Nakit",
  type: "cash",
  openingBalance: 1_000_000,
  openingDate: "2026-11-01",
};

function makeData(
  items: RuleItem[],
  transactions: Transaction[],
  accounts: Account[] = [NAKIT],
): ScryeData {
  return {
    initialized: true,
    config: { version: 1, lang: "tr", currency: "TRY" },
    accounts,
    items,
    transactions,
    issues: [],
    brokenFiles: [],
    skippedFiles: [],
    readOnly: false,
    needsMigration: false,
  };
}

function monthly(
  id: string,
  kind: "income" | "expense",
  amount: Kurus,
  day: number,
  extra: Partial<RuleItem> = {},
): RuleItem {
  const dd = String(day).padStart(2, "0");
  return {
    id,
    name: id,
    kind,
    amount,
    note: "",
    rule: { freq: "monthly", start: `2026-01-${dd}`, monthDays: [day] },
    ...extra,
  };
}

function summary(data: ScryeData, today = TODAY) {
  return aheadMonths(data, buildForecast(data, today, aheadHorizonDays(today)), today);
}

describe("aheadHorizonDays", () => {
  it("11 ay sonrasının son gününe kadar", () => {
    // 2026-12-18 → 2027-11-30: 348 gün
    expect(aheadHorizonDays(TODAY)).toBe(348);
    expect(aheadHorizonDays("2027-01-01")).toBe(365);
  });
});

describe("aheadMonths", () => {
  const items = [monthly("maas", "income", 3_000_000, 1), monthly("kira", "expense", 1_200_000, 5)];
  const transactions: Transaction[] = [
    {
      id: "m",
      date: "2026-12-01",
      kind: "income",
      amount: 3_000_000,
      itemId: "maas",
      planned: "2026-12-01",
    },
    {
      id: "k",
      date: "2026-12-05",
      kind: "expense",
      amount: 1_200_000,
      itemId: "kira",
      planned: "2026-12-05",
    },
    { id: "h", date: "2026-12-10", kind: "expense", amount: 50_000, note: "market" },
  ];

  it("12 ay, ilki bu ay; satırlar zincirlenir", () => {
    const s = summary(makeData(items, transactions));
    expect(s.months).toHaveLength(AHEAD_MONTHS);
    expect(s.months[0]!.month).toBe("2026-12");
    expect(s.months[0]!.current).toBe(true);
    expect(s.months[11]!.month).toBe("2027-11");
    for (let i = 0; i < s.months.length; i++) {
      const m = s.months[i]!;
      expect(m.net).toBe(m.income - m.expense);
      if (m.opening !== null) expect(m.opening + m.net).toBe(m.closing);
      if (i > 0) expect(m.opening).toBe(s.months[i - 1]!.closing);
    }
  });

  it("bu ay: gerçekleşen + kalan tahmin", () => {
    const data = makeData(items, transactions);
    const m = summary(data).months[0]!;
    // Kasım'da işlem yok: Kasım sonu bakiyesi açılış bakiyesidir.
    expect(m.opening).toBe(currentBalance(data, "2026-11-30"));
    expect(m.income).toBe(3_000_000);
    // Gerçekleşen kira + market; gecikmiş kalem yalnız bu ayın başından aranır (Kasım'a bakılmaz).
    expect(m.expense).toBe(1_200_000 + 50_000);
    expect(m.closing).toBe(1_000_000 + 3_000_000 - 1_250_000);
  });

  it("gelecek aylar planlı tutarlar", () => {
    const m = summary(makeData(items, transactions)).months[1]!;
    expect(m.month).toBe("2027-01");
    expect(m.income).toBe(3_000_000);
    expect(m.expense).toBe(1_200_000);
    expect(m.net).toBe(1_800_000);
  });

  it("eksi ay ve ay içi eksi gün", () => {
    const tight = [
      monthly("maas", "income", 1_000_000, 25),
      monthly("kira", "expense", 1_100_000, 5),
    ];
    const s = summary(makeData(tight, []));
    // Ocak: 5'inde kira → eksi, 25'inde maaş; ay sonu açılış − 100.000
    const jan = s.months[1]!;
    expect(jan.low.date).toBe("2027-01-05");
    expect(s.firstNegativeDay).not.toBeNull();
    // Her ay 100.000 eriyor; kira ayın 5'inde bakiyeyi maaştan önce eksiye çeker.
    expect(s.firstNegativeMonth).not.toBeNull();
    const neg = s.months.find((m) => m.month === s.firstNegativeMonth)!;
    expect(neg.closing).toBeLessThan(0);
  });

  it("artıda kalan veri: uyarı yok", () => {
    const s = summary(makeData([monthly("maas", "income", 3_000_000, 1)], []));
    expect(s.firstNegativeMonth).toBeNull();
    expect(s.firstNegativeDay).toBeNull();
    expect(s.totals.net).toBe(s.totals.income - s.totals.expense);
  });

  it("kart harcaması ekstre ayına düşer, zincir bozulmaz", () => {
    const kart: Account = {
      id: "kart",
      name: "Kart",
      type: "card",
      statementDay: 10,
      dueDay: 20,
      openingBalance: 0,
      openingDate: "2026-11-01",
    };
    const tx: Transaction[] = [
      { id: "c1", date: "2026-12-15", kind: "expense", amount: 300_000, accountId: "kart" },
    ];
    const data = makeData([], tx, [NAKIT, kart]);
    const s = summary(data);
    const dec = s.months[0]!;
    const jan = s.months[1]!;
    // 15 Aralık harcaması 10 Ocak ekstresine, 20 Ocak'ta ödenir.
    expect(dec.expense).toBe(0);
    expect(jan.expense).toBe(300_000);
    expect(dec.opening! + dec.net).toBe(dec.closing);
  });

  it("hesaplar bu ay açıldıysa açılış bilinmez, gider işlem toplamı", () => {
    const yeni: Account = { ...NAKIT, openingDate: "2026-12-03" };
    const s = summary(
      makeData([], [{ id: "x", date: "2026-12-04", kind: "expense", amount: 10_000 }], [yeni]),
    );
    expect(s.months[0]!.opening).toBeNull();
    expect(s.months[0]!.expense).toBe(10_000);
    expect(s.months[1]!.opening).toBe(s.months[0]!.closing);
  });

  it("kısa tahmin: yalnız tam kapsanan aylar", () => {
    const data = makeData(items, transactions);
    expect(aheadMonths(data, buildForecast(data, TODAY, 60), TODAY).months).toHaveLength(2);
  });

  it("12 aylık tahmin yoğun veride hızlı", () => {
    const many = Array.from({ length: 40 }, (_, i) =>
      monthly(`k${i}`, "expense", 10_000 + i, (i % 28) + 1),
    );
    const data = makeData(many, []);
    const t0 = performance.now();
    summary(data);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});
