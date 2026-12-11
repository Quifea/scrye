import { describe, expect, it } from "vitest";
import {
  ForecastError,
  forecast,
  nextIncome,
  spendable,
  variableAllocations,
  type ForecastInput,
  type PlannedItem,
} from "./forecast";
import { sumMoney } from "./money";

const TL = (lira: number) => lira * 100;

// 2026-12-11 cuma. 2027-01-01 cuma, 2026-12-15 salı, 2027-01-05 salı.
const maas: PlannedItem = {
  id: "maas",
  name: "Maaş",
  kind: "income",
  amount: TL(30000),
  rule: { freq: "monthly", start: "2026-01-01", monthDays: [1], weekend: "before" },
};
const kira: PlannedItem = {
  id: "kira",
  name: "Kira",
  kind: "expense",
  amount: TL(15000),
  rule: { freq: "monthly", start: "2026-01-05" },
};
const kart: PlannedItem = {
  id: "kart",
  name: "Kredi kartı",
  kind: "expense",
  amount: TL(8000),
  rule: { freq: "monthly", start: "2026-01-15" },
};

const base: ForecastInput = {
  today: "2026-12-11",
  openingBalance: TL(5000),
  items: [maas, kira, kart],
  horizonDays: 31,
};

const closingOn = (result: ReturnType<typeof forecast>, date: string) =>
  result.days.find((d) => d.date === date)?.closing;

describe("günlük bakiye", () => {
  it("pencere bugün dahil horizonDays gündür", () => {
    const result = forecast(base);
    expect(result.days).toHaveLength(31);
    expect(result.days[0]?.date).toBe("2026-12-11");
    expect(result.days[30]?.date).toBe("2027-01-10");
  });

  it("her günün kapanışı ertesi günün açılışıdır", () => {
    const { days } = forecast(base);
    for (let i = 1; i < days.length; i++) expect(days[i]?.opening).toBe(days[i - 1]?.closing);
    expect(days[0]?.opening).toBe(TL(5000));
  });

  it("olaylar doğru günde, doğru işaretle", () => {
    const result = forecast(base);
    expect(closingOn(result, "2026-12-14")).toBe(TL(5000));
    expect(closingOn(result, "2026-12-15")).toBe(TL(-3000));
    expect(closingOn(result, "2027-01-01")).toBe(TL(27000));
    expect(closingOn(result, "2027-01-05")).toBe(TL(12000));
    const jan1 = result.days.find((d) => d.date === "2027-01-01");
    expect(jan1?.events).toMatchObject([
      { itemId: "maas", amount: TL(30000), nominal: "2027-01-01" },
    ]);
  });

  it("ilk eksi gün ve en düşük nokta", () => {
    const result = forecast(base);
    expect(result.firstNegativeDay).toBe("2026-12-15");
    expect(result.lowest).toEqual({ date: "2026-12-15", balance: TL(-3000) });
    expect(spendable(result)).toBe(0);
  });

  it("hiç eksiye düşmüyorsa null", () => {
    const result = forecast({ ...base, openingBalance: TL(9000) });
    expect(result.firstNegativeDay).toBeNull();
    expect(spendable(result)).toBe(TL(1000));
  });

  it("hafta sonuna denk gelen maaş önceki cuma yatar", () => {
    // 2026-11-01 pazar → 2026-10-30 cuma.
    const result = forecast({ ...base, today: "2026-10-28", horizonDays: 7, items: [maas] });
    expect(result.days.find((d) => d.date === "2026-10-30")?.income).toBe(TL(30000));
    expect(result.days.find((d) => d.date === "2026-11-01")?.income).toBe(0);
  });

  it("aynı gündeki olaylar: önce gelir, sonra gider", () => {
    const sameDay: PlannedItem = {
      ...kira,
      id: "fatura",
      name: "Fatura",
      rule: { freq: "monthly", start: "2026-01-01" },
    };
    const result = forecast({
      ...base,
      today: "2027-01-01",
      horizonDays: 1,
      items: [sameDay, maas],
    });
    expect(result.days[0]?.events.map((e) => e.itemId)).toEqual(["maas", "fatura"]);
    expect(result.days[0]?.income).toBe(TL(30000));
    expect(result.days[0]?.expense).toBe(TL(-15000));
  });

  it("istisnadaki tutar kullanılır", () => {
    const zam: PlannedItem = {
      ...kira,
      rule: { ...kira.rule, exceptions: [{ date: "2027-01-05", amount: TL(17500) }] },
    };
    const result = forecast({ ...base, items: [zam] });
    expect(result.days.find((d) => d.date === "2027-01-05")?.expense).toBe(TL(-17500));
  });
});

describe("gerçekleşen ve gecikmiş", () => {
  it("ödenmiş tekrar tahmine girmez", () => {
    const result = forecast({ ...base, settled: [{ itemId: "kart", nominal: "2026-12-15" }] });
    expect(result.firstNegativeDay).toBeNull();
    expect(closingOn(result, "2027-01-05")).toBe(TL(20000));
    expect(spendable(result)).toBe(TL(5000));
  });

  it("geriye bakışta işaretlenmemiş gider bugüne yazılır, gelir yalnız listelenir", () => {
    const result = forecast({ ...base, lookbackFrom: "2026-12-01" });
    expect(result.overdue.map((e) => [e.itemId, e.nominal])).toEqual([
      ["maas", "2026-12-01"],
      ["kira", "2026-12-05"],
    ]);
    expect(result.days[0]?.events).toMatchObject([
      { itemId: "kira", overdue: true, date: "2026-12-05" },
    ]);
    expect(result.days[0]?.closing).toBe(TL(-10000));
    expect(result.firstNegativeDay).toBe("2026-12-11");
  });

  it("geriye bakışta ödenmiş olan gecikmiş sayılmaz", () => {
    const result = forecast({
      ...base,
      lookbackFrom: "2026-12-01",
      settled: [
        { itemId: "maas", nominal: "2026-12-01" },
        { itemId: "kira", nominal: "2026-12-05" },
      ],
    });
    expect(result.overdue).toEqual([]);
  });

  it("geriye bakış yoksa geçmiş yok sayılır", () => {
    expect(forecast(base).overdue).toEqual([]);
  });
});

describe("değişken harcama bütçesi", () => {
  it("bu ayın kalanı, harcanandan sonra kalan bütçeye göre yayılır", () => {
    const result = forecast({
      ...base,
      items: [],
      variableBudget: { monthly: TL(3100), spentThisMonth: TL(1000) },
    });
    // Aralıkta 21 gün kaldı (11-31): 2100 / 21 = 100 TL. Ocakta 3100 / 31 = 100 TL.
    for (const day of result.days) expect(day.variable).toBe(TL(-100));
    expect(result.days.at(-1)?.closing).toBe(TL(5000) - 31 * TL(100));
  });

  it("bütçe aşılmışsa bu ay için 0", () => {
    const allocations = variableAllocations(
      { monthly: TL(3000), spentThisMonth: TL(3500) },
      "2026-12-11",
      "2026-12-31",
    );
    expect([...allocations.values()].every((v) => v === 0)).toBe(true);
  });

  it("kuruş kalanı ayın son gününe eklenir, aylık toplam korunur", () => {
    const allocations = variableAllocations({ monthly: 1000 }, "2026-02-01", "2026-03-31");
    const feb = [...allocations].filter(([d]) => d.startsWith("2026-02")).map(([, v]) => v);
    expect(feb).toHaveLength(28);
    expect(sumMoney(feb)).toBe(1000);
    expect(allocations.get("2026-02-01")).toBe(35);
    expect(allocations.get("2026-02-28")).toBe(55);
    const mar = [...allocations].filter(([d]) => d.startsWith("2026-03")).map(([, v]) => v);
    expect(sumMoney(mar)).toBe(1000);
  });

  it("pencere ay ortasında biterse yalnız penceredeki günler", () => {
    const allocations = variableAllocations({ monthly: TL(3100) }, "2027-01-01", "2027-01-10");
    expect(allocations.size).toBe(10);
  });
});

describe("ay özeti", () => {
  it("gelir, gider, değişken, net ve kapanış", () => {
    const result = forecast({
      ...base,
      settled: [{ itemId: "kart", nominal: "2026-12-15" }],
      variableBudget: { monthly: TL(3100), spentThisMonth: TL(1000) },
    });
    expect(result.months).toEqual([
      {
        month: "2026-12",
        income: 0,
        expense: 0,
        variable: TL(-2100),
        net: TL(-2100),
        closing: TL(2900),
      },
      {
        month: "2027-01",
        income: TL(30000),
        expense: TL(-15000),
        variable: TL(-1000),
        net: TL(14000),
        closing: TL(16900),
      },
    ]);
  });

  it("aylar yıl geçişinde sıralı", () => {
    const result = forecast({ ...base, horizonDays: 90 });
    expect(result.months.map((m) => m.month)).toEqual(["2026-12", "2027-01", "2027-02", "2027-03"]);
  });
});

describe("harcanabilir ve sıradaki gelir", () => {
  it("spendable belirli bir güne kadar", () => {
    const result = forecast({
      ...base,
      settled: [{ itemId: "kart", nominal: "2026-12-15" }],
      openingBalance: TL(1000),
    });
    // 2027-01-05'e kadar en düşük 1000, sonrası kira yüzünden de 1000+30000-15000.
    expect(spendable(result, "2026-12-31")).toBe(TL(1000));
    expect(spendable(result)).toBe(TL(1000));
  });

  it("nextIncome", () => {
    const result = forecast(base);
    expect(nextIncome(result)).toMatchObject({ itemId: "maas", date: "2027-01-01" });
    expect(nextIncome(forecast({ ...base, items: [kira] }))).toBeNull();
  });
});

describe("bitmiş ve sayılı kalemler", () => {
  it("bitişi geçmiş kural tahmine girmez", () => {
    const eski: PlannedItem = {
      ...kira,
      id: "eski",
      rule: { freq: "monthly", start: "2025-01-05", end: "2025-12-05" },
    };
    const result = forecast({ ...base, items: [eski] });
    expect(result.days.every((d) => d.events.length === 0)).toBe(true);
  });

  it("taksitli alımın kalan taksitleri", () => {
    const taksit: PlannedItem = {
      id: "telefon",
      name: "Telefon taksidi",
      kind: "expense",
      amount: TL(2500),
      rule: { freq: "monthly", start: "2026-10-20", count: 3 },
    };
    const result = forecast({ ...base, items: [taksit], horizonDays: 120 });
    const events = result.days.flatMap((d) => d.events);
    expect(events.map((e) => e.date)).toEqual(["2026-12-20"]);
  });
});

describe("girdi doğrulama", () => {
  it.each<[string, Partial<ForecastInput>]>([
    ["bugün", { today: "2026-13-01" }],
    ["bakiye", { openingBalance: 1.5 }],
    ["gün sayısı", { horizonDays: 0 }],
    ["geriye bakış", { lookbackFrom: "dün" }],
    ["aynı kimlik", { items: [kira, kira] }],
    ["negatif tutar", { items: [{ ...kira, amount: -5 }] }],
    ["bozuk kural", { items: [{ ...kira, rule: { freq: "monthly", start: "2026-02-30" } }] }],
    ["bütçe", { variableBudget: { monthly: -1 } }],
  ])("hata: %s", (_, patch) => {
    expect(() => forecast({ ...base, ...patch })).toThrow(ForecastError);
  });
});
