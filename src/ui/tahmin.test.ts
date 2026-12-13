/**
 * Sonraki ay kartı ve erken işaretleme. Kurgu, deneme klasöründe görülen durumun küçük ve
 * anonim eşi: maaş ve kira gelecek aylar için bugünün tarihiyle "ödendi" işaretlenmiş, karta
 * bağlı haftalık kalem ekstreyle ödeniyor.
 */
import { describe, expect, it } from "vitest";
import type { Kurus } from "@/core";
import type { RuleItem, ScryeData, Transaction } from "@/storage";
import { monthEstimate, prepaidInMonth, type MonthEstimate } from "./dashboard";
import { buildForecast, paymentFor, quickPayable } from "./model";

const TODAY = "2026-12-12";

function item(
  id: string,
  kind: "income" | "expense",
  amount: Kurus,
  rule: RuleItem["rule"],
  accountId = "banka",
): RuleItem {
  return { id, name: id, kind, amount, note: "", rule, accountId };
}

const monthly = (day: number) => ({
  freq: "monthly" as const,
  start: `2026-01-${String(day).padStart(2, "0")}`,
  monthDays: [day],
});

function makeData(transactions: Transaction[], items: RuleItem[] = []): ScryeData {
  return {
    initialized: true,
    config: { version: 1, lang: "tr", currency: "TRY", variableBudget: 600_000 },
    accounts: [
      { id: "banka", name: "Banka", type: "bank", openingBalance: 10_000_000 },
      { id: "kart", name: "Kart", type: "card", statementDay: 10, dueDay: 20 },
    ],
    items: [
      item("maas", "income", 3_000_000, monthly(1)),
      item("kira", "expense", 1_500_000, monthly(5)),
      // Her pazartesi, kartla.
      item(
        "spor",
        "expense",
        45_000,
        { freq: "weekly", start: "2026-01-05", weekdays: [1] },
        "kart",
      ),
      ...items,
    ],
    transactions,
    issues: [],
    brokenFiles: [],
    skippedFiles: [],
    readOnly: false,
    needsMigration: false,
  };
}

let seq = 0;
function paid(itemId: string, planned: string, date: string, amount: Kurus): Transaction {
  const kind = itemId === "maas" ? "income" : "expense";
  return { id: `t-${++seq}`, date, kind, amount, accountId: "banka", itemId, planned };
}

const december = [
  paid("maas", "2026-12-01", "2026-12-01", 3_000_000),
  paid("kira", "2026-12-05", "2026-12-05", 1_500_000),
];
// Ocak'ın maaşı ve kirası bugün, 12 Aralık tarihiyle işaretlenmiş.
const early = [
  paid("maas", "2027-01-01", TODAY, 3_000_000),
  paid("kira", "2027-01-05", TODAY, 1_500_000),
];

function reconciles(e: MonthEstimate): void {
  expect(e.opening).not.toBeNull();
  expect(e.closing).toBe(e.opening! + e.income - e.fixedExpense - e.variableShare);
}

describe("sonraki ay kartı: devreden + gelir − giderler − harcama = ay sonu", () => {
  it("normal ay: gelir ve giderler tahmindeki olaylar, devreden önceki ayın kapanışı", () => {
    const data = makeData(december);
    const f = buildForecast(data, TODAY);
    const jan = monthEstimate(data, f, "2027-01", TODAY);
    reconciles(jan);
    expect(jan.opening).toBe(f.months.find((m) => m.month === "2026-12")!.closing);
    expect(jan.closing).toBe(f.months.find((m) => m.month === "2027-01")!.closing);
    expect(jan.income).toBe(3_000_000);
    // Kira + 20 Ocak ekstresi: 11 Aralık–10 Ocak pazartesileri (14, 21, 28 Aralık, 4 Ocak).
    expect(jan.fixedExpense).toBe(1_500_000 + 4 * 45_000);
    expect(jan.prepaid).toEqual({ income: 0, expense: 0 });
  });

  it("erken işaretlenen tekrar: gelir/giderde sayılmaz, notta görünür, hesap yine tutar", () => {
    const data = makeData([...december, ...early]);
    const f = buildForecast(data, TODAY);
    const jan = monthEstimate(data, f, "2027-01", TODAY);
    reconciles(jan);
    // Maaş zaten devreden bakiyede: ocakta ikinci kez sayılırsa ay sonu tutmaz.
    expect(jan.income).toBe(0);
    expect(jan.fixedExpense).toBe(4 * 45_000);
    expect(jan.prepaid).toEqual({ income: 3_000_000, expense: 1_500_000 });
    expect(jan.closing).toBe(f.months.find((m) => m.month === "2027-01")!.closing);
    // Ay içinde ödenen tekrar erken sayılmaz.
    expect(prepaidInMonth(data, "2026-12")).toEqual({ income: 0, expense: 0 });
  });

  it("bugünün ayı: devreden bugünkü bakiye, harcama ayın kalanı", () => {
    const data = makeData([
      ...december,
      { id: "t-market", date: "2026-12-06", kind: "expense", amount: 100_000 },
    ]);
    const f = buildForecast(data, TODAY);
    const dec = monthEstimate(data, f, "2026-12", TODAY);
    reconciles(dec);
    expect(dec.opening).toBe(f.days[0]!.opening);
    expect(dec.variable).toBe(600_000);
    expect(dec.variableShare).toBe(500_000);
    expect(dec.closing).toBe(f.months.find((m) => m.month === "2026-12")!.closing);
  });

  it("tahmin dışındaki ay: kalem tekrarları, bakiye yok", () => {
    const data = makeData(december);
    const f = buildForecast(data, TODAY, 30);
    const feb = monthEstimate(data, f, "2027-02", TODAY);
    expect(feb.opening).toBeNull();
    expect(feb.closing).toBeNull();
    expect(feb.income).toBe(3_000_000);
  });
});

describe("tek tıkla işaretleme yalnız günü gelmiş tekrarda", () => {
  const data = makeData(december, [
    item("fatura", "expense", 80_000, monthly(10)),
    item("aidat", "expense", 50_000, monthly(12)),
  ]);
  data.transactions.push({ id: "t-ileri", date: "2026-12-30", kind: "expense", amount: 1_000 });
  const f = buildForecast(data, TODAY);
  const events = [...f.overdue, ...f.days.flatMap((d) => d.events)];
  const find = (itemId: string, date: string) =>
    events.find((e) => e.itemId === itemId && e.date === date)!;

  it("gecikmiş ve bugünkü tekrar işaretlenir, kendi tarihiyle ya da bugünle", () => {
    const overdue = find("fatura", "2026-12-10");
    expect(quickPayable(overdue, TODAY)).toBe(true);
    expect(paymentFor(overdue, data, TODAY, new Set()).date).toBe("2026-12-10");
    const due = find("aidat", TODAY);
    expect(quickPayable(due, TODAY)).toBe(true);
    expect(paymentFor(due, data, TODAY, new Set())).toMatchObject({
      date: TODAY,
      itemId: "aidat",
      planned: TODAY,
    });
  });

  it("günü gelmemiş tekrar, ekstre ve ileri tarihli işlem tek tıkla işaretlenmez", () => {
    expect(quickPayable(find("maas", "2027-01-01"), TODAY)).toBe(false);
    expect(quickPayable(find("kira", "2027-01-05"), TODAY)).toBe(false);
    const statement = events.find((e) => e.card)!;
    expect(quickPayable(statement, TODAY)).toBe(false);
    expect(quickPayable(find("islem:t-ileri", "2026-12-30"), TODAY)).toBe(false);
  });
});
