import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { MemoryAdapter, ScryeStore, type Account } from "@/storage";
import {
  buildForecast,
  cardDaysEdit,
  categoriesOf,
  currentBalance,
  dayMonthWeekday,
  groupCategory,
  describeRule,
  money,
  moneyShort,
  monthCells,
  monthTitle,
  newTransactionId,
  parseMonthDay,
  previewDates,
  shiftMonth,
  slugify,
  uniqueId,
  variableSpent,
} from "./model";

function walk(d: string): string[] {
  return readdirSync(d).flatMap((f) =>
    statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)],
  );
}

async function sample() {
  const root = "examples/ornek-veri";
  const files = Object.fromEntries(
    walk(root).map((p) => [relative(root, p).replace(/\\/g, "/"), readFileSync(p, "utf8")]),
  );
  return new ScryeStore(new MemoryAdapter(files)).load();
}

describe("metin", () => {
  it("tarih ve ay başlığı", () => {
    expect(dayMonthWeekday("2026-12-14")).toBe("14 Aralık, pazartesi");
    expect(monthTitle("2027-02")).toBe("Şubat 2027");
  });

  it("tutar: gerçek eksi işareti, isteğe bağlı artı, kısa biçim", () => {
    expect(money(-13_923_5)).toBe("−1.392,35 ₺");
    expect(money(3_000_000, { signed: true })).toBe("+30.000,00 ₺");
    expect(money(0, { signed: true })).toBe("0,00 ₺");
    // Kuruşsuz yazım en yakın liraya yuvarlar.
    expect(moneyShort(1_752_194)).toBe("17.522 ₺"); // 17.521,94 → 17.522
    expect(moneyShort(-8_513)).toBe("−85 ₺"); // 85,13 → 85
    expect(moneyShort(1_999)).toBe("20 ₺"); // 19,99 → 20
    expect(moneyShort(1_950)).toBe("20 ₺"); // 19,50 → 20 (yarım yukarı)
    expect(moneyShort(1_949)).toBe("19 ₺"); // 19,49 → 19
    expect(moneyShort(99_950)).toBe("1.000 ₺"); // 999,50 → 1.000; gruplama yuvarlamadan sonra
    expect(moneyShort(-1_950)).toBe("−20 ₺"); // mutlak değer yuvarlanır, işaret sonra
    expect(money(5)).toBe("0,05 ₺");
    expect(money(123_456_789_01)).toBe("123.456.789,01 ₺");
    expect(money(-100, { currency: "EUR" })).toMatch(/^−.*1,00/);
  });

  it("ay günü ekleri", async () => {
    const { daySuffix, fullDate } = await import("./model");
    const want = {
      1: "1'i",
      2: "2'si",
      3: "3'ü",
      4: "4'ü",
      5: "5'i",
      6: "6'sı",
      7: "7'si",
      8: "8'i",
      9: "9'u",
      10: "10'u",
      20: "20'si",
      23: "23'ü",
      30: "30'u",
      31: "31'i",
    };
    for (const [n, text] of Object.entries(want)) expect(daySuffix(Number(n))).toBe(text);
    expect(fullDate("2026-12-11")).toBe("11 Aralık 2026, cuma");
  });

  it("kural özeti", () => {
    expect(describeRule({ freq: "monthly", start: "2026-01-01", monthDays: [1] })).toBe(
      "Her ayın 1'i",
    );
    expect(describeRule({ freq: "monthly", start: "2026-01-31", monthDays: [15, "last"] })).toBe(
      "Her ayın 15'i ve son günü",
    );
    expect(describeRule({ freq: "weekly", start: "2026-01-01", weekdays: [1, 4] })).toBe(
      "Her pazartesi ve perşembe",
    );
    expect(describeRule({ freq: "weekly", start: "2026-01-05", interval: 2 })).toBe(
      "2 haftada bir pazartesi",
    );
    expect(describeRule({ freq: "monthly", start: "2026-10-20", count: 6 })).toBe(
      "Her ayın 20'si, 6 kez",
    );
    expect(describeRule({ freq: "once", start: "2026-12-24" })).toBe("Tek sefer, 24 Aralık 2026");
    expect(describeRule({ freq: "yearly", start: "2026-03-08", end: "2030-03-08" })).toBe(
      "Her yıl 8 Mart, 8 Mart 2030 tarihine kadar",
    );
  });
});

describe("hesap", () => {
  it("örnek veride bugünkü bakiye ve tahmin motorla aynı", async () => {
    const data = await sample();
    // 6 Aralık kart harcaması (842,35) 20 Aralık ekstresinde, pazardan 21ine kayar; o güne kadar bakiyede.
    expect(currentBalance(data, "2026-12-11")).toBe(2_000_000);
    expect(currentBalance(data, "2026-12-22")).toBe(1_915_765);
    expect(variableSpent(data, "2026-12-11")).toBe(84_235);
    const f = buildForecast(data, "2026-12-11", 90);
    expect(f.lowest.balance).toBeLessThan(2_000_000);
    expect(f.days).toHaveLength(90);
  });

  it("kart: ekstre olayı son ödeme gününde; senaryo kaydedilmeden ikinci tahmin", async () => {
    const data = await sample();
    const f = buildForecast(data, "2026-12-11", 60);
    const dec20 = f.days.find((d) => d.date === "2026-12-20")!;
    expect(dec20.events.some((e) => e.card)).toBe(false);
    const stmt = f.days.flatMap((d) => d.events).find((e) => e.card)!;
    expect(stmt.date).toBe("2026-12-21"); // 20 Aralık pazar → pazartesi
    expect(stmt.card!.lines.some((l) => l.sourceId === "t-market-1206")).toBe(true);

    const onCard = buildForecast(data, "2026-12-11", 60, {
      name: "Telefon",
      amount: 1_200_000,
      installments: 12,
      date: "2026-12-11",
      accountId: "kart",
    });
    const sum = (x: typeof f) => x.days.reduce((s, d) => s + d.expense, 0);
    // 11 Aralık kesimden (10'u) sonra: 1. taksit 20 Ocak ekstresinde, 2. taksit 60 günün dışında.
    expect(sum(f) - sum(onCard)).toBe(100_000);
    const cash = buildForecast(data, "2026-12-11", 60, {
      name: "Telefon",
      amount: 300_000,
      installments: 3,
      date: "2026-12-11",
    });
    expect(sum(f) - sum(cash)).toBe(200_000); // 11 Aralık + 11 Ocak
    expect(data.transactions).toHaveLength(3);
    const big = {
      ...data,
      transactions: [
        ...data.transactions,
        {
          id: "t-tel",
          date: "2026-12-11",
          kind: "expense" as const,
          amount: 600_000,
          accountId: "kart",
          installments: 6,
        },
      ],
    };
    expect(variableSpent(big, "2026-12-11")).toBe(84_235); // taksitli alım değişken sayılmaz
  });

  it("kategoriler: hazır liste + veride kullanılanlar, büyük/küçük harf duyarsız", async () => {
    const data = await sample();
    const cats = categoriesOf(data);
    expect(cats).toContain("Maaş");
    expect(new Set(cats.map((c) => c.toLocaleLowerCase("tr"))).size).toBe(cats.length);
    const own = categoriesOf({ ...data, config: { ...data.config, categories: ["Ev"] } });
    expect(own[0]).toBe("Ev");
    expect(own).toContain("Market");
  });
});

describe("groupCategory", () => {
  it("türün kategorisi: listedeki yazımıyla, yoksa önerilen ad; taksit boş kalmaz", () => {
    expect(groupCategory("bill", ["Ev", "Fatura"])).toBe("Fatura");
    expect(groupCategory("subscription", ["abonelik"])).toBe("abonelik");
    expect(groupCategory("installment", ["Ev", "Kart"])).toBe("Taksit");
    expect(groupCategory("installment", ["kredi"])).toBe("kredi");
    expect(groupCategory("installment", ["Kredi", "TAKSİT"])).toBe("TAKSİT");
    expect(groupCategory("none", ["Ev"])).toBe("");
  });
});

describe("takvim", () => {
  it("Aralık 2026 pazartesiden başlayan 5 hafta", () => {
    const cells = monthCells("2026-12");
    expect(cells).toHaveLength(35);
    expect(cells[0]).toEqual({ date: "2026-11-30", inMonth: false });
    expect(cells[1]).toEqual({ date: "2026-12-01", inMonth: true });
    expect(cells.at(-1)).toEqual({ date: "2027-01-03", inMonth: false });
  });

  it("Şubat 2027 pazartesi başlar, 4 hafta", () => {
    const cells = monthCells("2027-02");
    expect(cells).toHaveLength(28);
    expect(cells.every((c) => c.inMonth)).toBe(true);
  });

  it("ay kaydırma yıl geçişini bilir", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(shiftMonth("2026-05", -17)).toBe("2024-12");
  });

  it("önizleme geçersiz kuralda boş", () => {
    expect(previewDates({ freq: "monthly", start: "2026-01-31" }, "2026-02-01", 2)).toHaveLength(2);
    expect(previewDates({ freq: "monthly", start: "bozuk" }, "2026-02-01")).toEqual([]);
  });
});

describe("kimlik", () => {
  it("Türkçe adı ASCII dosya adına çevirir", () => {
    expect(slugify("Kira (ev)")).toBe("kira-ev");
    expect(slugify("Şükrü'nün İnternet Faturası")).toBe("sukrunun-internet-faturasi");
    expect(slugify("   ")).toBe("kalem");
    expect(slugify("é".repeat(3) + " x")).toBe("eee-x");
    expect(slugify("a".repeat(80))).toHaveLength(48);
  });

  it("çakışmada sayı ekler", () => {
    expect(uniqueId("kira", new Set())).toBe("kira");
    expect(uniqueId("kira", new Set(["kira", "kira-2"]))).toBe("kira-3");
  });

  it("işlem kimliği biçimi ve çakışmasız", () => {
    let n = 0;
    const seq = () => [0, 0, 0.5][n++] ?? 0.5;
    const first = newTransactionId("2026-12-11", new Set(), seq);
    expect(first).toBe("t-20261211-0000");
    expect(newTransactionId("2026-12-11", new Set([first]), seq)).toMatch(
      /^t-20261211-[a-z0-9]{4}$/,
    );
  });
});

describe("tutar girişi", () => {
  it("Türkçe ve noktalı yazımı parseMoney biçimine çevirir", async () => {
    const { normalizeAmount } = await import("./model");
    expect(normalizeAmount("12.500,50")).toBe("12500.50");
    expect(normalizeAmount("12500,5")).toBe("12500.5");
    expect(normalizeAmount("12.500")).toBe("12500");
    expect(normalizeAmount("12500.50")).toBe("12500.50");
    expect(normalizeAmount(" 1 250 ₺")).toBe("1250");
    expect(normalizeAmount("1.250.000")).toBe("1250000");
    const { parseAmount, amountInput } = await import("./model");
    expect(parseAmount("1.250,50")).toBe(125_050);
    expect(parseAmount("0")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("-5")).toBeNull();
    expect(amountInput(125_050)).toBe("1250,50");
    expect(amountInput(100_000)).toBe("1000");
    expect(parseAmount(amountInput(125_005))).toBe(125_005);
  });
});

describe("kart günleri", () => {
  const card: Account = { id: "kk", name: "Kart", type: "card", statementDay: 10, dueDay: 20 };

  it("iki gün birlikte değişince tek kayıt, ara durum yok", () => {
    expect(cardDaysEdit(card, "15", "25")).toEqual({
      kind: "save",
      account: { ...card, statementDay: 15, dueDay: 25 },
    });
    expect(cardDaysEdit(card, " 10 ", "20")).toEqual({ kind: "same" });
  });

  it("boş kutu günü siler, geçersiz gün reddedilir", () => {
    const edit = cardDaysEdit(card, "", "20");
    expect(edit.kind).toBe("save");
    expect(edit.kind === "save" && "statementDay" in edit.account).toBe(false);
    expect(cardDaysEdit(card, "32", "20")).toEqual({ kind: "invalid" });
    expect(cardDaysEdit(card, "10", "a")).toEqual({ kind: "invalid" });
    expect(parseMonthDay("0")).toBeUndefined();
    expect(parseMonthDay("31")).toBe(31);
  });
});
