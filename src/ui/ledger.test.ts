import { describe, expect, it } from "vitest";
import { sumMoney, type Kurus } from "@/core";
import type { Account, RuleItem, ScryeData, Transaction } from "@/storage";
import { categoryBreakdown } from "./dashboard";
import {
  cardInstallments,
  dailySpending,
  feedEvent,
  feedPayable,
  filterFeed,
  groupOf,
  groupTotals,
  monthEntries,
  monthFeed,
  monthLedger,
  monthMovements,
  monthlyEquivalent,
  recurringList,
  yearGrid,
} from "./ledger";
import { buildForecast, paymentFor } from "./model";

const TODAY = "2026-12-12"; // cumartesi

const NAKIT: Account = { id: "nakit", name: "Nakit", type: "cash", openingBalance: 0 };
const KART: Account = { id: "kart", name: "Kart", type: "card", statementDay: 10, dueDay: 20 };

function makeData(opts: {
  items?: RuleItem[];
  transactions?: Transaction[];
  budget?: Kurus;
  budgets?: Record<string, Kurus>;
}): ScryeData {
  return {
    initialized: true,
    config: {
      version: 1,
      lang: "tr",
      currency: "TRY",
      variableBudget: opts.budget,
      budgets: opts.budgets,
    },
    accounts: [NAKIT, KART],
    items: opts.items ?? [],
    transactions: opts.transactions ?? [],
    issues: [],
    brokenFiles: [],
    skippedFiles: [],
    readOnly: false,
    needsMigration: false,
  };
}

function item(
  id: string,
  kind: "income" | "expense",
  amount: Kurus,
  rule: RuleItem["rule"],
  extra: Partial<RuleItem> = {},
): RuleItem {
  return { id, name: id, kind, amount, note: "", rule, ...extra };
}

function monthly(
  id: string,
  kind: "income" | "expense",
  amount: Kurus,
  day: number,
  extra: Partial<RuleItem> = {},
  rule: Partial<RuleItem["rule"]> = {},
): RuleItem {
  const dd = String(day).padStart(2, "0");
  return item(
    id,
    kind,
    amount,
    { freq: "monthly", start: `2026-01-${dd}`, monthDays: [day], ...rule },
    extra,
  );
}

let txSeq = 0;
function tx(
  date: string,
  kind: "income" | "expense",
  amount: Kurus,
  extra: Partial<Transaction> = {},
): Transaction {
  return { id: `t-${++txSeq}`, date, kind, amount, ...extra };
}

// ---------- groupOf / monthlyEquivalent ----------

describe("groupOf", () => {
  it("gelir, dosyadaki grup, sayılı kural, tek sefer, düzenli", () => {
    expect(groupOf(monthly("maas", "income", 1, 1, { group: "bill" }))).toBe("income");
    expect(groupOf(monthly("netflix", "expense", 1, 1, { group: "subscription" }))).toBe(
      "subscription",
    );
    expect(groupOf(monthly("tel", "expense", 1, 1, {}, { count: 6 }))).toBe("installment");
    expect(groupOf(monthly("tel", "expense", 1, 1, { group: "bill" }, { count: 6 }))).toBe("bill");
    expect(groupOf(item("tatil", "expense", 1, { freq: "once", start: "2026-12-20" }))).toBe(
      "once",
    );
    expect(groupOf(monthly("kira", "expense", 1, 1))).toBe("regular");
  });
});

describe("monthlyEquivalent", () => {
  const rule = (r: Partial<RuleItem["rule"]>) =>
    ({ start: "2026-01-05", ...r }) as RuleItem["rule"];
  const eq = (amount: Kurus, r: Partial<RuleItem["rule"]>) =>
    monthlyEquivalent(item("x", "expense", amount, rule(r)));

  it("haftalık: gün sayısı × 52 / 12 / aralık, yuvarlanır", () => {
    expect(eq(10_000, { freq: "weekly", weekdays: [1, 3] })).toBe(86_667); // 86666,67
    expect(eq(10_000, { freq: "weekly" })).toBe(43_333); // 43333,33
    expect(eq(10_000, { freq: "weekly", interval: 2 })).toBe(21_667); // 21666,67
  });

  it("aylık, yıllık, tek sefer", () => {
    expect(eq(5_000, { freq: "monthly", monthDays: [1, 15] })).toBe(10_000);
    expect(eq(5_000, { freq: "monthly" })).toBe(5_000);
    expect(eq(30_000, { freq: "monthly", interval: 3 })).toBe(10_000);
    expect(eq(120_000, { freq: "yearly" })).toBe(10_000);
    expect(eq(120_000, { freq: "yearly", interval: 2 })).toBe(5_000);
    expect(eq(100_001, { freq: "yearly" })).toBe(8_333); // 8333,4
    expect(eq(99_999, { freq: "once" })).toBe(0);
  });
});

// ---------- recurringList ----------

describe("recurringList", () => {
  const items: RuleItem[] = [
    monthly("netflix", "expense", 19_999, 5, { group: "subscription", accountId: "kart" }),
    monthly(
      "telefon",
      "expense",
      50_000,
      15,
      {},
      {
        start: "2026-10-15",
        count: 6,
        exceptions: [{ date: "2027-01-15", amount: 60_000 }],
      },
    ),
    monthly("spor", "expense", 30_000, 1, {}, { end: "2026-11-30" }),
    item("sigorta", "expense", 240_000, { freq: "yearly", start: "2027-02-01" }, { group: "bill" }),
    monthly("maas", "income", 3_000_000, 15),
    item("bozuk", "expense", 1_000, { freq: "monthly", start: "2026-13-01" }),
    item("tatil", "expense", 100_000, { freq: "once", start: "2026-12-20" }),
  ];
  const transactions = [
    tx("2026-10-15", "expense", 50_000, { itemId: "telefon", planned: "2026-10-15" }),
    // Aralık taksiti erken ödendi; kasım ödenmedi.
    tx("2026-12-10", "expense", 50_000, { itemId: "telefon", planned: "2026-12-15" }),
  ];
  const data = makeData({ items, transactions });
  const rows = recurringList(data, TODAY);
  const byId = (id: string) => rows.find((r) => r.item.id === id)!;

  it("sıra: aktif, yaklaşan, bitmiş; sonraki tarih artan", () => {
    expect(rows.map((r) => r.item.id)).toEqual([
      "maas",
      "netflix",
      "telefon",
      "tatil",
      "sigorta",
      "bozuk",
      "spor",
    ]);
  });

  it("aktif abonelik: sonraki tekrar, 12 aylık gerçek toplam, ödeme yolu", () => {
    expect(byId("netflix")).toMatchObject({
      group: "subscription",
      status: "active",
      next: "2027-01-05",
      nextAmount: 19_999,
      monthly: 19_999,
      yearly: 239_988, // 2027-01-05 … 2027-12-05
      method: "credit",
    });
    expect(byId("netflix").remaining).toBeUndefined();
    expect(byId("netflix").paidCount).toBeUndefined();
  });

  it("taksit: ödenmiş tekrar atlanır, istisna tutarı, kalan ve ödenen sayısı", () => {
    const r = byId("telefon");
    expect(r).toMatchObject({
      group: "installment",
      status: "active",
      next: "2027-01-15",
      nextAmount: 60_000,
      monthly: 50_000,
      yearly: 210_000, // 15 Ara (ödenmiş de olsa) + 60.000 + 50.000 + 50.000
      // 6 tekrar: 15 Eki … 15 Mar. Ödenen: ekim, aralık (erken). Kasım gecikmiş ama ödenmemiş
      // → kalan: kasım 50.000 + ocak 60.000 + şubat 50.000 + mart 50.000 = 210.000 (4 tekrar).
      remaining: { count: 4, amount: 210_000, last: "2027-03-15" },
      paidCount: 2, // 6 − 4
    });
    expect(r.method).toBeUndefined();
  });

  it("bitmiş kalem: sıfırlar; ödenmemiş geçmiş tekrarlar kalan sayılır", () => {
    expect(byId("spor")).toMatchObject({
      status: "ended",
      monthly: 0,
      yearly: 0,
      // 1 Oca … 1 Kas = 11 tekrar, hiçbiri ödenmedi (kart dışı): 11 × 30.000 = 330.000
      remaining: { count: 11, amount: 330_000, last: "2026-11-01" },
    });
    expect(byId("spor").next).toBeUndefined();
    expect(byId("spor").paidCount).toBeUndefined();
  });

  it("yaklaşan kalem: aylık 0, yıllık sayılır", () => {
    expect(byId("sigorta")).toMatchObject({
      group: "bill",
      status: "upcoming",
      next: "2027-02-01",
      monthly: 0,
      yearly: 240_000,
    });
    expect(byId("tatil")).toMatchObject({
      group: "once",
      status: "upcoming",
      next: "2026-12-20",
      monthly: 0,
      yearly: 100_000,
    });
  });

  it("gelir ve bozuk kural", () => {
    expect(byId("maas")).toMatchObject({
      group: "income",
      status: "active",
      next: "2026-12-15",
      monthly: 3_000_000,
      yearly: 36_000_000,
    });
    const broken = byId("bozuk");
    expect(broken).toMatchObject({ status: "ended", monthly: 0, yearly: 0, group: "regular" });
    expect(broken.next).toBeUndefined();
  });

  it("karta bağlı kalem: günü gelen tekrar kendiliğinden ödenmiş sayılır", () => {
    const d = makeData({
      items: [
        monthly(
          "kurs",
          "expense",
          10_000,
          5,
          { accountId: "kart" },
          {
            start: "2026-10-05",
            count: 6,
          },
        ),
      ],
    });
    // 5 Eki, 5 Kas, 5 Ara ≤ 12 Ara → ödendi; 5 Oca, 5 Şub, 5 Mar kalır.
    expect(recurringList(d, TODAY)[0]).toMatchObject({
      next: "2027-01-05",
      remaining: { count: 3, amount: 30_000, last: "2027-03-05" },
      paidCount: 3,
    });
    // Aynı kalem nakitte: hiçbiri ödenmemiş → 6 kalan (3'ü gecikmiş), 0 ödenen.
    const cash = makeData({
      items: [monthly("kurs", "expense", 10_000, 5, {}, { start: "2026-10-05", count: 6 })],
    });
    expect(recurringList(cash, TODAY)[0]).toMatchObject({
      remaining: { count: 6, amount: 60_000, last: "2027-03-05" },
      paidCount: 0,
    });
  });

  it("ayın 31'i şubatta son güne kayar; bugünkü tekrar 'sonraki'dir", () => {
    const d = makeData({ items: [monthly("ay-sonu", "expense", 10_000, 31)] });
    expect(recurringList(d, "2027-02-10")[0]).toMatchObject({ next: "2027-02-28" });
    expect(recurringList(d, "2026-12-31")[0]).toMatchObject({ next: "2026-12-31" });
  });

  it("groupTotals: sayı yalnız aktif; tutarlar aktif + yaklaşan; her grup anahtarı var", () => {
    // Yaklaşan sigorta (bill) ve tatil (once) sayılmaz ama yıllık tutarları girer.
    expect(groupTotals(rows)).toEqual({
      income: { count: 1, monthly: 3_000_000, yearly: 36_000_000 },
      subscription: { count: 1, monthly: 19_999, yearly: 239_988 },
      bill: { count: 0, monthly: 0, yearly: 240_000 },
      installment: { count: 1, monthly: 50_000, yearly: 210_000 },
      regular: { count: 0, monthly: 0, yearly: 0 },
      once: { count: 0, monthly: 0, yearly: 100_000 },
    });
  });
});

// ---------- cardInstallments ----------

describe("cardInstallments", () => {
  const data = makeData({
    transactions: [
      // Kart (kesim 10, son ödeme 20): kesimden sonra → aralık ekstresi; hafta sonu kayar.
      tx("2026-11-25", "expense", 300_000, { accountId: "kart", installments: 3, note: "Telefon" }),
      // Nakit, ayın 31'i: taksitler ay sonuna kırpılır, yıl geçer.
      tx("2026-10-31", "expense", 100_001, { installments: 4, category: "Elektronik" }),
      tx("2026-01-05", "expense", 60_000, { installments: 3, note: "Kulaklık" }),
      tx("2026-12-12", "expense", 20_000, { installments: 2 }),
      tx("2026-12-01", "expense", 5_000, { installments: 1 }),
      tx("2026-12-01", "income", 5_000, { installments: 3 }),
    ],
  });
  const list = cardInstallments(data, TODAY);

  it("devam edenler önce (sonraki ödeme artan), bitmişler sonda", () => {
    expect(list.map((p) => p.name)).toEqual(["Telefon", "Elektronik", "Taksitli alım", "Kulaklık"]);
  });

  it("kart döngüsüyle son ödeme günleri (hafta sonu kaydırması dahil)", () => {
    expect(list[0]).toMatchObject({
      total: 300_000,
      count: 3,
      per: 100_000,
      paid: 0,
      remainingAmount: 300_000,
      nextDue: "2026-12-21", // 20 Aralık pazar → pazartesi
      lastDue: "2027-02-22", // 20 Şubat cumartesi → pazartesi
      method: "credit",
    });
  });

  it("döngüsüz: harcama gününden aylık, ay sonu kırpma ve yıl geçişi", () => {
    expect(list[1]).toMatchObject({
      total: 100_001,
      count: 4,
      per: 25_000,
      paid: 2, // 31 Ekim, 30 Kasım
      remainingAmount: 50_001, // 25.000 + 25.001
      nextDue: "2026-12-31",
      lastDue: "2027-01-31",
    });
    expect(list[1]!.method).toBeUndefined();
  });

  it("bugün ödenen taksit ödenmiş sayılır; bitmiş alım", () => {
    expect(list[2]).toMatchObject({ paid: 1, nextDue: "2027-01-12", remainingAmount: 10_000 });
    expect(list[3]).toMatchObject({
      paid: 3,
      count: 3,
      remainingAmount: 0,
      lastDue: "2026-03-05",
    });
    expect(list[3]!.nextDue).toBeUndefined();
  });
});

// ---------- monthLedger ----------

describe("monthLedger", () => {
  const items: RuleItem[] = [
    monthly("kira", "expense", 1_500_000, 1, { category: "Ev" }),
    monthly("aidat", "expense", 20_000, 15, { category: "Ev" }),
    monthly("Elektrik", "expense", 50_000, 20, { category: "fatura" }),
    monthly("Su", "expense", 20_000, 8, { category: "Fatura" }), // gecikmiş
    monthly("netflix", "expense", 19_999, 5, { category: "Abonelik", accountId: "kart" }),
    monthly("maas", "income", 3_000_000, 15, { category: "Maaş" }),
    monthly("iade", "income", 1_000, 3, { accountId: "kart" }), // karttaki gelir sayılmaz
  ];
  const transactions = [
    tx("2026-12-01", "expense", 1_500_000, { itemId: "kira", planned: "2026-12-01" }),
    // Aralık aidatı kasımda ödendi: aralıkta ne gerçek ne bekleyen.
    tx("2026-11-30", "expense", 20_000, { itemId: "aidat", planned: "2026-12-15" }),
    tx("2026-12-03", "expense", 30_000, { category: "Fatura" }),
    tx("2026-11-25", "expense", 300_000, {
      accountId: "kart",
      installments: 3,
      category: "Elektronik",
    }),
    tx("2026-10-31", "expense", 100_001, { installments: 4, category: "elektronik" }),
    tx("2026-12-10", "expense", 45_000, { category: "Market" }),
    tx("2026-12-20", "expense", 10_000, { category: "market" }), // ileri tarihli
    tx("2026-11-28", "expense", 999, { category: "Market" }),
    tx("2026-12-02", "income", 10_000),
    tx("2026-12-04", "income", 7_000, { accountId: "kart" }), // kart iadesi
  ];
  const budgets = { market: 40_000, Eğlence: 50_000, EV: 2_000_000 };
  const data = makeData({ items, transactions, budgets });
  const dec = monthLedger(data, "2026-12", TODAY);

  it("gider satırları: gerçek, bekleyen, bütçe, aşım, sıra", () => {
    expect(dec.expense).toEqual([
      {
        category: "Ev",
        actual: 1_500_000,
        pending: 0,
        expected: 1_500_000,
        budget: 2_000_000,
        over: false,
        items: ["kira", "aidat"],
      },
      {
        category: "Elektronik",
        actual: 0,
        pending: 125_000, // kart taksiti 25 Ara + nakit taksit 31 Ara
        expected: 125_000,
        over: false,
        items: [],
      },
      {
        category: "Fatura",
        actual: 30_000,
        pending: 70_000,
        expected: 100_000,
        over: false,
        items: ["Elektrik", "Su"],
      },
      {
        category: "Market",
        actual: 45_000,
        pending: 10_000,
        expected: 55_000,
        budget: 40_000,
        over: true,
        items: [],
      },
      {
        // Kart kalemi, 5 Ara ≤ bugün, ödeme kaydı yok → kendiliğinden çekildi: gerçek.
        category: "Abonelik",
        actual: 19_999,
        pending: 0,
        expected: 19_999,
        over: false,
        items: ["netflix"],
      },
      {
        category: "Eğlence",
        actual: 0,
        pending: 0,
        expected: 0,
        budget: 50_000,
        over: false,
        items: [],
      },
    ]);
  });

  it("gelir satırları ve toplamlar", () => {
    expect(dec.income).toEqual([
      {
        category: "Maaş",
        actual: 0,
        pending: 3_000_000,
        expected: 3_000_000,
        over: false,
        items: ["maas"],
      },
      {
        category: "Kategorisiz",
        actual: 10_000,
        pending: 0,
        expected: 10_000,
        over: false,
        items: [],
      },
    ]);
    expect(dec.totals).toEqual({
      income: { actual: 10_000, pending: 3_000_000, expected: 3_010_000 },
      // gerçek: Ev 1.500.000 + Fatura 30.000 + Market 45.000 + Abonelik 19.999 = 1.594.999
      // bekleyen: Elektronik 125.000 + Fatura 70.000 + Market 10.000 = 205.000
      expense: { actual: 1_594_999, pending: 205_000, expected: 1_799_999 },
      // 10.000 − 1.594.999; 3.000.000 − 205.000; 3.010.000 − 1.799.999
      net: { actual: -1_584_999, pending: 2_795_000, expected: 1_210_001 },
    });
  });

  it("taksitin yıl geçişi ve şubatta 31'i olan kalem", () => {
    const d = makeData({
      items: [monthly("ay-sonu", "expense", 10_000, 31, { category: "Ev" })],
      transactions: [tx("2026-11-30", "expense", 90_000, { installments: 3, category: "Tatil" })],
    });
    const jan = monthLedger(d, "2027-01", TODAY);
    expect(jan.expense.find((r) => r.category === "Tatil")?.pending).toBe(30_000);
    expect(monthLedger(d, "2027-02", TODAY).expense).toEqual([
      {
        category: "Ev",
        actual: 0,
        pending: 10_000,
        expected: 10_000,
        over: false,
        items: ["ay-sonu"],
      },
    ]);
  });

  it("bozuk kural atlanır, fırlatmaz", () => {
    const d = makeData({
      items: [item("bozuk", "expense", 1_000, { freq: "monthly", start: "2026-13-01" })],
      transactions: [tx("2026-12-01", "expense", 500)],
    });
    expect(monthLedger(d, "2026-12", TODAY).totals.expense).toEqual({
      actual: 500,
      pending: 0,
      expected: 500,
    });
  });

  it("categoryBreakdown ile kategori başına toplamda tutarlı (bu ay ve ufuktaki gelecek ay)", () => {
    // Pano günü gelmiş kart kalemini hâlâ "planlanan" sayar, defter "gerçek"e koyar
    // (ör. aralık netflix'i); dağılım farklı, kategori toplamı (gerçek+bekleyen) aynı olmalı.
    const f = buildForecast(data, TODAY, 120);
    for (const ym of ["2026-12", "2027-01", "2027-03"]) {
      const shares = categoryBreakdown(data, f, ym, TODAY, 99);
      const ledger = monthLedger(data, ym, TODAY);
      const fromLedger = Object.fromEntries(
        ledger.expense
          .filter((r) => r.expected > 0)
          .map((r) => [r.category.toLocaleLowerCase("tr"), r.expected]),
      );
      const fromShares = Object.fromEntries(
        shares.map((s) => [s.category.toLocaleLowerCase("tr"), s.paid + s.planned]),
      );
      expect(fromLedger).toEqual(fromShares);
      expect(ledger.totals.expense.expected).toBe(sumMoney(shares.map((s) => s.paid + s.planned)));
    }
  });
});

// ---------- yearGrid ----------

describe("yearGrid", () => {
  const today = "2026-03-15";
  const data = makeData({
    items: [
      monthly("maas", "income", 100_000, 1, { category: "Maaş" }),
      monthly("kira", "expense", 40_000, 1, { category: "Ev" }),
    ],
    transactions: [
      tx("2026-01-01", "income", 100_000, { itemId: "maas", planned: "2026-01-01" }),
      tx("2026-02-01", "income", 100_000, { itemId: "maas", planned: "2026-02-01" }),
      tx("2026-03-01", "income", 100_000, { itemId: "maas", planned: "2026-03-01" }),
      tx("2026-01-01", "expense", 40_000, { itemId: "kira", planned: "2026-01-01" }),
      // Şubat ve mart kirası ödenmedi: her ay beklenen (gerçek + ödenmemiş) gösterilir.
      tx("2026-02-10", "expense", 5_000, { category: "Market" }),
      tx("2026-03-10", "expense", 3_000, { category: "market" }),
      tx("2026-04-02", "expense", 2_000, { category: "MARKET" }),
      tx("2026-11-20", "expense", 90_000, { installments: 3, category: "Elektronik" }),
    ],
  });
  const grid = yearGrid(data, 2026, today);
  const k = 1_000;

  it("aylar, tür ve satırlar", () => {
    expect(grid.months).toEqual([
      "2026-01",
      "2026-02",
      "2026-03",
      "2026-04",
      "2026-05",
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    expect(grid.kind).toEqual(["past", "past", "current", ...Array(9).fill("future")]);
    expect(grid.income).toEqual([
      { category: "Maaş", values: Array(12).fill(100 * k), total: 1_200 * k },
    ]);
    expect(grid.expense).toEqual([
      // Şubat: ödenmemiş kira bekleyen olarak girer → 12 ay × 40.000 = 480.000
      { category: "Ev", values: Array(12).fill(40 * k), total: 480 * k },
      { category: "Elektronik", values: [...Array(10).fill(0), 30 * k, 30 * k], total: 60 * k },
      { category: "Market", values: [0, 5 * k, 3 * k, 2 * k, ...Array(8).fill(0)], total: 10 * k },
    ]);
  });

  it("toplamlar, net ve kümülatif", () => {
    expect(grid.totals.income).toEqual(Array(12).fill(100 * k));
    // Ev 40 her ay; + Market şub 5, mar 3, nis 2; + Elektronik kas/ara 30.
    expect(grid.totals.expense).toEqual([
      40 * k,
      45 * k,
      43 * k,
      42 * k,
      ...Array(6).fill(40 * k),
      70 * k,
      70 * k,
    ]);
    // 100 − gider
    expect(grid.totals.net).toEqual([
      60 * k,
      55 * k,
      57 * k,
      58 * k,
      ...Array(6).fill(60 * k),
      30 * k,
      30 * k,
    ]);
    expect(grid.totals.cumulative).toEqual(
      // 60, +55, +57, +58, +60 × 6, +30, +30
      [60, 115, 172, 230, 290, 350, 410, 470, 530, 590, 620, 650].map((n) => n * k),
    );
  });

  it("monthLedger ile tutarlı; taksit ertesi yılın ocağına geçer", () => {
    const mar = monthLedger(data, "2026-03", today);
    expect(grid.totals.expense[2]).toBe(mar.totals.expense.expected);
    // Geçmiş ay da beklenen: şubat = 5.000 gerçek + 40.000 ödenmemiş kira.
    const feb = monthLedger(data, "2026-02", today);
    expect(feb.totals.expense).toEqual({ actual: 5 * k, pending: 40 * k, expected: 45 * k });
    expect(grid.totals.expense[1]).toBe(feb.totals.expense.expected);
    const next = yearGrid(data, 2027, today);
    expect(next.kind).toEqual(Array(12).fill("future"));
    expect(next.expense.find((r) => r.category === "Elektronik")?.values[0]).toBe(30 * k);
  });
});

// ---------- dailySpending ----------

describe("dailySpending", () => {
  const transactions = [
    tx("2026-12-12", "expense", 15_000, { category: "Market" }),
    tx("2026-12-12", "expense", 5_000),
    tx("2026-12-12", "expense", 100_000, { itemId: "kira", planned: "2026-12-12" }),
    tx("2026-12-12", "income", 50_000),
    tx("2026-12-07", "expense", 10_000), // pazartesi
    tx("2026-12-06", "expense", 7_000), // önceki haftanın pazarı
    tx("2026-12-01", "expense", 120_000, { installments: 3 }), // toplamlara girmez
    tx("2026-11-30", "expense", 3_000),
    tx("2026-12-13", "expense", 9_999), // ileri tarihli
  ];

  it("bugün, hafta (pazartesiden), ay; bugünün listesi", () => {
    const r = dailySpending(makeData({ transactions }), TODAY);
    // bugün 15.000 + 5.000; hafta + 7 Ara 10.000; ay + 6 Ara 7.000 (taksitli 120.000 hariç)
    expect(r).toMatchObject({
      today: 20_000,
      week: 30_000,
      month: 37_000,
      daysLeft: 20,
      installmentsThisMonth: 1,
    });
    expect(r.todayList.map((t) => t.amount)).toEqual([15_000, 5_000]);
    expect(r.allowance).toBeUndefined();
  });

  it("bugünkü taksitli alım listede görünür, toplamlara girmez", () => {
    const r = dailySpending(
      makeData({
        transactions: [...transactions, tx("2026-12-12", "expense", 40_000, { installments: 2 })],
      }),
      TODAY,
    );
    expect(r).toMatchObject({ today: 20_000, week: 30_000, month: 37_000 });
    expect(r.todayList.map((t) => t.amount)).toEqual([15_000, 5_000, 40_000]);
    // 1 Ara ve 12 Ara; 30 Kasım'daki ya da ileri tarihli olsa sayılmazdı.
    expect(r.installmentsThisMonth).toBe(2);
  });

  it("günlük pay: aşağı yuvarlanır, alt sınır 0", () => {
    expect(dailySpending(makeData({ transactions, budget: 300_000 }), TODAY).allowance).toBe(
      13_150,
    );
    // Taksitli alım düşmez: (300.007 − 37.000) / 20 = 13150,35
    expect(dailySpending(makeData({ transactions, budget: 300_007 }), TODAY).allowance).toBe(
      13_150,
    );
    expect(dailySpending(makeData({ transactions, budget: 30_000 }), TODAY).allowance).toBe(0);
  });

  it("hafta ay sınırını geçer; ay sonu ve şubat", () => {
    const d = makeData({
      transactions: [tx("2026-12-29", "expense", 4_000), tx("2027-01-01", "expense", 6_000)],
      budget: 31_000,
    });
    const r = dailySpending(d, "2027-01-02"); // cumartesi; pazartesi 28 Aralık
    expect(r).toMatchObject({ week: 10_000, month: 6_000, daysLeft: 30, allowance: 833 });
    expect(dailySpending(d, "2026-12-31")).toMatchObject({ daysLeft: 1, today: 0 });
    expect(dailySpending(d, "2027-02-28").daysLeft).toBe(1);
    expect(dailySpending(d, "2028-02-28").daysLeft).toBe(2);
  });
});

// ---------- monthEntries ----------

describe("monthEntries", () => {
  const data = makeData({
    items: [monthly("kira", "expense", 1_500_000, 1, { category: "Ev" })],
    transactions: [
      // Kasımda alındı, 6 taksit: 600.005 → 5 × 100.000 + son 100.005.
      tx("2026-11-25", "expense", 600_005, {
        accountId: "kart",
        installments: 6,
        category: "Elektronik",
      }),
      tx("2026-12-03", "expense", 5_000, { category: " ELEKTRONİK " }),
      tx("2026-11-10", "expense", 8_000, { category: "Elektronik" }), // başka ay
      tx("2026-12-04", "expense", 9_000, { category: "Market" }), // başka kategori
      tx("2026-12-05", "income", 3_000, { category: "Elektronik" }), // başka tür
      tx("2026-12-01", "expense", 1_500_000, { itemId: "kira", planned: "2026-12-01" }),
      tx("2026-12-02", "income", 10_000, { category: "Satış" }),
      tx("2026-12-04", "income", 7_000, { accountId: "kart", category: "Satış" }), // kart iadesi
    ],
  });

  it("önceki ayda alınan taksitin bu aya düşen payı ve harf duyarsız kategori", () => {
    const list = monthEntries(data, "2026-12", "expense", "elektronik");
    // Aralık: 2. pay (25 Kas + 1 ay = 25 Ara) 100.000; 3 Ara düz işlem. Tarih azalan.
    expect(list.map(({ date, amount, part }) => ({ date, amount, part }))).toEqual([
      { date: "2026-12-25", amount: 100_000, part: "2/6" },
      { date: "2026-12-03", amount: 5_000, part: undefined },
    ]);
    expect(list[1]).not.toHaveProperty("part");
    // Son pay kalan kuruşu taşır: 25 Kas + 5 ay = 25 Nis.
    expect(monthEntries(data, "2027-04", "expense", "Elektronik")).toMatchObject([
      { date: "2027-04-25", amount: 100_005, part: "6/6" },
    ]);
    // Kaleme bağlı işlem kalemin kategorisiyle eşleşir.
    expect(monthEntries(data, "2026-12", "expense", "ev").map((e) => e.amount)).toEqual([
      1_500_000,
    ]);
  });

  it("karttaki gelir atlanır", () => {
    const list = monthEntries(data, "2026-12", "income", "Satış");
    expect(list.map((e) => e.amount)).toEqual([10_000]);
    expect(monthEntries(data, "2026-12", "income", "Elektronik").map((e) => e.amount)).toEqual([
      3_000,
    ]);
  });
});

describe("monthMovements", () => {
  const tx = (
    id: string,
    date: string,
    kind: "income" | "expense",
    amount: Kurus,
  ): Transaction => ({
    id,
    date,
    kind,
    amount,
  });
  const data = makeData({
    transactions: [
      tx("b", "2026-12-03", "expense", 2_000),
      tx("a", "2026-12-03", "expense", 1_000),
      tx("c", "2026-12-10", "income", 50_000),
      tx("d", "2026-11-30", "expense", 9_999),
      tx("e", "2027-01-01", "expense", 9_999),
    ],
  });

  it("yalnız seçili ay; en yeni gün önce, gün içinde kimlik sırası; toplamlar", () => {
    const m = monthMovements(data, "2026-12");
    expect(m.days.map((d) => [d.date, d.txs.map((t) => t.id)])).toEqual([
      ["2026-12-10", ["c"]],
      ["2026-12-03", ["a", "b"]],
    ]);
    expect(m.income).toBe(50_000);
    expect(m.expense).toBe(3_000);
  });

  it("boş ay", () => {
    expect(monthMovements(data, "2026-10")).toEqual({ income: 0, expense: 0, days: [] });
  });
});

describe("monthFeed", () => {
  const items: RuleItem[] = [
    monthly("kira", "expense", 1_500_000, 1, { category: "Ev" }),
    monthly("su", "expense", 20_000, 8, { category: "Fatura" }), // ödenmedi, gecikti
    monthly("elektrik", "expense", 50_000, 20, { category: "Fatura" }), // bekliyor
    monthly("netflix", "expense", 19_999, 5, { category: "Abonelik", accountId: "kart" }),
    monthly("maas", "income", 3_000_000, 15, { category: "Maaş" }),
    monthly("iade", "income", 1_000, 3, { accountId: "kart" }), // karttaki gelir kalemi yok
  ];
  const transactions = [
    {
      id: "kira-1201",
      date: "2026-12-01",
      kind: "expense" as const,
      amount: 1_500_000,
      itemId: "kira",
      planned: "2026-12-01",
    },
    {
      id: "m1",
      date: "2026-12-10",
      kind: "expense" as const,
      amount: 45_000,
      category: "Market",
      note: "Migros",
      accountId: "nakit",
    },
    { id: "m2", date: "2026-12-10", kind: "expense" as const, amount: 5_000 },
    {
      id: "ileri",
      date: "2026-12-20",
      kind: "expense" as const,
      amount: 10_000,
      category: "Market",
    },
    {
      id: "taksit",
      date: "2026-11-25",
      kind: "expense" as const,
      amount: 300_000,
      installments: 3,
      category: "Elektronik",
      accountId: "kart",
    },
    { id: "kasim", date: "2026-11-30", kind: "expense" as const, amount: 9_999 },
  ];
  const data = makeData({ items, transactions });

  it("gerçekleşenler güne göre, en yeni önce; bekleyenler tarihe göre; günün neti", () => {
    const f = monthFeed(data, "2026-12", TODAY);
    expect(f.days.map((d) => [d.date, d.entries.map((e) => e.key), d.net])).toEqual([
      ["2026-12-10", ["tx:m1", "tx:m2"], -50_000],
      ["2026-12-05", ["item:netflix|2026-12-05"], -19_999],
      ["2026-12-01", ["tx:kira-1201"], -1_500_000],
    ]);
    expect(f.planned.map((e) => [e.key, e.status])).toEqual([
      ["item:su|2026-12-08", "overdue"],
      ["item:maas|2026-12-15", "planned"],
      ["item:elektrik|2026-12-20", "planned"],
      ["tx:ileri", "planned"],
      ["tx:taksit:2", "planned"],
    ]);
    expect(f.plannedNet).toBe(-20_000 + 3_000_000 - 50_000 - 10_000 - 100_000);
  });

  it("satır bilgisi: ad, kategori, işaretli tutar, hesap, taksit payı", () => {
    const f = monthFeed(data, "2026-12", TODAY);
    const all = [...f.planned, ...f.days.flatMap((d) => d.entries)];
    const byKey = Object.fromEntries(all.map((e) => [e.key, e]));
    expect(byKey["tx:m1"]).toMatchObject({
      name: "Migros",
      category: "Market",
      amount: -45_000,
      accountId: "nakit",
      status: "done",
    });
    expect(byKey["tx:m2"]).toMatchObject({ name: "", category: "Kategorisiz" });
    expect(byKey["tx:kira-1201"]).toMatchObject({ name: "kira", category: "Ev" });
    expect(byKey["tx:taksit:2"]).toMatchObject({ amount: -100_000, part: "2/3" });
    expect(byKey["item:maas|2026-12-15"]).toMatchObject({ amount: 3_000_000, kind: "income" });
    expect(byKey["item:netflix|2026-12-05"]?.tx).toBeUndefined();
    expect(all.some((e) => e.key.startsWith("item:iade"))).toBe(false);
  });

  it("akışın toplamı Defter'in ay tablosunu tutar", () => {
    const f = monthFeed(data, "2026-12", TODAY);
    const l = monthLedger(data, "2026-12", TODAY);
    const all = [...f.planned, ...f.days.flatMap((d) => d.entries)];
    const sum = (kind: "income" | "expense") =>
      Math.abs(sumMoney(all.filter((e) => e.kind === kind).map((e) => e.amount)));
    expect(sum("expense")).toBe(l.totals.expense.expected);
    expect(sum("income")).toBe(l.totals.income.expected);
  });

  it("süzgeç: gelir, gider, planlı; boş gün düşer, net yeniden", () => {
    const f = monthFeed(data, "2026-12", TODAY);
    expect(filterFeed(f, "all")).toBe(f);
    const income = filterFeed(f, "income");
    expect(income.days).toEqual([]);
    expect(income.planned.map((e) => e.key)).toEqual(["item:maas|2026-12-15"]);
    expect(income.plannedNet).toBe(3_000_000);
    const planned = filterFeed(f, "planned");
    expect(planned.days).toEqual([]);
    expect(planned.planned).toHaveLength(5);
    const expense = filterFeed(f, "expense");
    expect(expense.days.map((d) => d.net)).toEqual([-50_000, -19_999, -1_500_000]);
    expect(expense.plannedNet).toBe(-180_000);
  });

  it("ödendi: yalnız günü gelmiş planlı tekrar; kayıtlı işlem ve ileri tarih değil", () => {
    const f = monthFeed(data, "2026-12", TODAY);
    const byKey = Object.fromEntries(f.planned.map((e) => [e.key, e]));
    expect(feedPayable(byKey["item:su|2026-12-08"]!, TODAY)).toBe(true);
    expect(feedPayable(byKey["item:maas|2026-12-15"]!, TODAY)).toBe(false); // ileri tarih
    expect(feedPayable(byKey["tx:ileri"]!, TODAY)).toBe(false);
    expect(feedPayable(byKey["tx:taksit:2"]!, TODAY)).toBe(false);
    // Aynı gün de tek tıkla işaretlenir.
    expect(feedPayable(byKey["item:maas|2026-12-15"]!, "2026-12-15")).toBe(true);
    // Gerçekleşmiş kart kalemi ödenmez.
    const netflix = f.days.flatMap((d) => d.entries).find((e) => e.itemId === "netflix")!;
    expect(feedEvent(netflix, TODAY)).toBeUndefined();
  });

  it("ödendi: olay Takvim'dekiyle aynı ödeme kaydını üretir; işaretlenince satır düşer", () => {
    const f = monthFeed(data, "2026-12", TODAY);
    const su = f.planned.find((e) => e.key === "item:su|2026-12-08")!;
    const event = feedEvent(su, TODAY)!;
    expect(event).toEqual({
      itemId: "su",
      name: "su",
      kind: "expense",
      amount: -20_000,
      nominal: "2026-12-08",
      date: "2026-12-08",
      overdue: true,
    });
    const tx = paymentFor(event, data, TODAY, new Set(data.transactions.map((t) => t.id)));
    expect(tx).toMatchObject({
      date: "2026-12-08", // gecikmiş: kendi günü
      kind: "expense",
      amount: 20_000,
      itemId: "su",
      planned: "2026-12-08",
      category: "Fatura",
    });
    const after = monthFeed(
      { ...data, transactions: [...data.transactions, tx] },
      "2026-12",
      TODAY,
    );
    expect(after.planned.some((e) => e.key === "item:su|2026-12-08")).toBe(false);
    expect(after.days.find((d) => d.date === "2026-12-08")?.entries[0]?.tx).toEqual(tx);
  });

  it("boş ay", () => {
    expect(monthFeed(makeData({}), "2026-12", TODAY)).toEqual({
      planned: [],
      plannedNet: 0,
      days: [],
    });
  });
});
