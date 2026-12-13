import { describe, expect, it } from "vitest";
import { addDays, type Kurus } from "@/core";
import type { Account, RuleItem, ScryeData, Transaction } from "@/storage";
import { dayDetail, plannedAction } from "./day";
import { monthLedger, monthMovements } from "./ledger";
import { buildForecast } from "./model";

const TODAY = "2026-12-12"; // cumartesi

const NAKIT: Account = { id: "nakit", name: "Nakit", type: "cash", openingBalance: 1_000_000 };
const KART: Account = { id: "kart", name: "Kart", type: "card", statementDay: 10, dueDay: 20 };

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

let seq = 0;
function tx(
  date: string,
  kind: "income" | "expense",
  amount: Kurus,
  extra: Partial<Transaction> = {},
): Transaction {
  return { id: `t-${++seq}`, date, kind, amount, accountId: "nakit", ...extra };
}

const ITEMS: RuleItem[] = [
  monthly("maas", "income", 3_000_000, 1),
  monthly("kira", "expense", 1_500_000, 5), // Aralık'ta ödenmedi: gecikmiş
  monthly("fatura", "expense", 50_000, 15),
  monthly("muzik", "expense", 6_000, 3, { accountId: "kart" }),
  monthly("erken", "expense", 20_000, 18), // 18 Aralık'taki, 10 Aralık'ta ödendi
];

const TXS: Transaction[] = [
  tx("2026-12-01", "income", 3_000_000, { itemId: "maas", planned: "2026-12-01" }),
  tx("2026-12-10", "expense", 20_000, { itemId: "erken", planned: "2026-12-18" }),
  tx("2026-12-12", "expense", 30_000, { note: "Market", category: "Market" }),
  tx("2026-12-12", "expense", 100_000, { accountId: "kart", note: "Kitap" }),
  tx("2026-12-16", "expense", 40_000, { note: "Hediye" }),
  tx("2026-11-05", "expense", 600_000, { accountId: "kart", note: "Telefon", installments: 3 }),
];

function makeData(opts: { items?: RuleItem[]; transactions?: Transaction[] } = {}): ScryeData {
  return {
    initialized: true,
    config: { version: 1, lang: "tr", currency: "TRY", variableBudget: 300_000 },
    accounts: [NAKIT, KART],
    items: opts.items ?? ITEMS,
    transactions: opts.transactions ?? TXS,
    issues: [],
    brokenFiles: [],
    skippedFiles: [],
    readOnly: false,
    needsMigration: false,
  };
}

function monthDays(ym: string): string[] {
  const out: string[] = [];
  for (let d = `${ym}-01`; d.startsWith(ym); d = addDays(d, 1)) out.push(d);
  return out;
}

describe("dayDetail: durumlar", () => {
  const data = makeData();
  const forecast = buildForecast(data, TODAY, 120);
  const at = (date: string) => dayDetail(data, forecast, date, TODAY);

  it("ödenmiş tekrar: ödendi, ödeme günüyle; nete girmez (ödeme hareket olarak sayılır)", () => {
    const d1 = at("2026-12-01");
    expect(d1.tense).toBe("past");
    expect(d1.planned).toEqual([
      expect.objectContaining({
        name: "maas",
        state: "paid",
        paidOn: "2026-12-01",
        counted: false,
      }),
    ]);
    expect(d1.movements.map((m) => m.name)).toEqual(["maas"]);
    expect(d1.net).toBe(3_000_000);
    expect(d1.closing).toBeNull();

    // Erken ödenmiş: kendi gününde "ödendi 10 Ara", 10'unda hareket.
    const d18 = at("2026-12-18");
    expect(d18.planned.find((p) => p.name === "erken")).toMatchObject({
      state: "paid",
      paidOn: "2026-12-10",
      counted: false,
    });
    expect(at("2026-12-10").movements.map((m) => m.amount)).toEqual([-20_000]);
  });

  it("geçmişte işaretlenmemiş: gecikmiş, nete girmez; bugünün panelinde gecikmiş olarak sayılır", () => {
    const d5 = at("2026-12-05");
    expect(d5.planned).toEqual([
      expect.objectContaining({
        name: "kira",
        state: "overdue",
        counted: false,
        amount: -1_500_000,
      }),
    ]);
    expect(d5.net).toBe(0);
    // Kendi gününde de "ödendi" akışına bağlanır: tahmindeki gecikmiş olayın aynısı.
    expect(d5.planned[0]?.event).toBe(forecast.overdue.find((e) => e.itemId === "kira"));
    expect(d5.planned[0]?.event?.nominal).toBe("2026-12-05");

    const today = at(TODAY);
    expect(today.tense).toBe("today");
    const kira = today.planned.find((p) => p.name === "kira");
    expect(kira).toMatchObject({ state: "overdue", counted: true, nominal: "2026-12-05" });
    expect(kira?.event?.overdue).toBe(true);
  });

  it("kart: karttaki işlem ve kart kalemi nete girmez, ekstre son ödeme gününde sayılır", () => {
    const today = at(TODAY);
    expect(today.movements.map((m) => [m.name, m.amount, m.onCard])).toEqual([
      ["Market", -30_000, false],
      ["Kitap", -100_000, true],
    ]);
    expect(at("2026-12-03").planned).toEqual([
      expect.objectContaining({ name: "muzik", state: "card", cardName: "Kart", counted: false }),
    ]);
    const due = at("2026-12-21"); // 20 Aralık pazar; ekstre yine 20'sinde mi, motor bilir
    const statementDay = [at("2026-12-20"), due].find((d) => d.planned.some((p) => p.statement));
    const statement = statementDay?.planned.find((p) => p.statement);
    expect(statement).toMatchObject({ state: "pending", counted: true, name: "Kart ekstresi" });
    expect(statement?.statement?.closing).toBe("2026-12-10");
    expect(statement?.amount).toBeLessThan(0);
  });

  it("ileri tarihli kayıtlı işlem hareket olarak görünür, planlıda tekrar edilmez", () => {
    const d16 = at("2026-12-16");
    expect(d16.tense).toBe("future");
    expect(d16.movements.map((m) => m.name)).toEqual(["Hediye"]);
    expect(d16.planned.some((p) => p.key.startsWith("islem:"))).toBe(false);
  });

  it("tahmin penceresi dışında: bekleyen kuraldan gelir, bakiye yok", () => {
    const short = buildForecast(data, TODAY, 10);
    const jan15 = dayDetail(data, short, "2027-01-15", TODAY);
    expect(jan15.planned).toEqual([
      expect.objectContaining({ name: "fatura", state: "pending", counted: true }),
    ]);
    expect(jan15.closing).toBeNull();
    expect(jan15.variable).toBe(0);
    expect(jan15.net).toBe(-50_000);
  });
});

describe("dayDetail: Defter ve tahminle tutarlılık", () => {
  const data = makeData();
  const forecast = buildForecast(data, TODAY, 120);

  it("hareketler Defter > Hareketler ile aynı işlemler, aynı sırada, aynı toplamlar", () => {
    for (const ym of ["2026-11", "2026-12"]) {
      const movements = monthMovements(data, ym);
      const days = monthDays(ym).map((d) => dayDetail(data, forecast, d, TODAY));
      const fromDays = [...days].reverse().flatMap((d) => d.movements.map((m) => m.tx));
      expect(fromDays).toEqual(movements.days.flatMap((d) => d.txs));
      const all = days.flatMap((d) => d.movements.map((m) => m.amount));
      expect(all.filter((a) => a > 0).reduce((s, a) => s + a, 0)).toBe(movements.income);
      expect(-all.filter((a) => a < 0).reduce((s, a) => s + a, 0)).toBe(movements.expense);
    }
  });

  it("tahmin penceresindeki her gün: bakiye takvimdekiyle aynı, net gün değişimine eşit", () => {
    for (const day of forecast.days) {
      const detail = dayDetail(data, forecast, day.date, TODAY);
      expect(detail.closing).toBe(day.closing);
      expect(detail.variable).toBe(day.variable);
      // Bugünün kayıtlı hareketleri tahminin açılış bakiyesinde zaten var.
      const already =
        day.date === TODAY
          ? detail.movements.filter((m) => !m.onCard).reduce((s, m) => s + m.amount, 0)
          : 0;
      expect(detail.net - already, day.date).toBe(day.closing - day.opening);
    }
  });

  it("gelecek ay: günlerin gelir ve giderleri Defter ay tablosunun beklenen toplamına eşit", () => {
    // Taksitli alım Defter'de aylara bölünür, gün panelinde alım gününde toplam görünür;
    // karşılaştırma taksitsiz veriyle.
    const plain = makeData({ transactions: TXS.filter((t) => !t.installments) });
    const fc = buildForecast(plain, TODAY, 120);
    const ym = "2027-01";
    let income = 0;
    let expense = 0;
    for (const date of monthDays(ym)) {
      const d = dayDetail(plain, fc, date, TODAY);
      const amounts = [
        ...d.movements.map((m) => m.amount),
        // Ekstre Defter'de ayrı satır değildir (harcamalar kendi gününde sayılır).
        ...d.planned.filter((p) => p.state !== "paid" && !p.statement).map((p) => p.amount),
      ];
      for (const a of amounts) {
        if (a > 0) income += a;
        else expense -= a;
      }
    }
    const ledger = monthLedger(plain, ym, TODAY);
    expect(income).toBe(ledger.totals.income.expected);
    expect(expense).toBe(ledger.totals.expense.expected);
    expect(income).toBe(3_000_000);
  });
});

describe("plannedAction: gün panelindeki ödendi eylemi", () => {
  const data = makeData();
  const forecast = buildForecast(data, TODAY, 120);
  const at = (date: string) => dayDetail(data, forecast, date, TODAY);
  const action = (date: string, name: string) => {
    const p = at(date).planned.find((x) => x.name === name);
    return p ? plannedAction(p, TODAY) : undefined;
  };

  it("gecikmiş tekrar hem kendi gününde hem bugünde tek tıkla işaretlenir", () => {
    expect(action("2026-12-05", "kira")).toBe("pay");
    expect(action(TODAY, "kira")).toBe("pay");
  });

  it("günü gelmemiş tekrar tek tıkla yazılmaz: erken ödeme penceresi", () => {
    expect(action("2026-12-15", "fatura")).toBe("early");
    expect(action("2027-01-01", "maas")).toBe("early");
  });

  it("ödenmiş, kartla ödenen ve ekstre için eylem yok", () => {
    expect(action("2026-12-01", "maas")).toBeNull();
    expect(action("2026-12-03", "muzik")).toBeNull();
    const statement = [at("2026-12-20"), at("2026-12-21")]
      .flatMap((d) => d.planned)
      .find((p) => p.statement);
    expect(statement && plannedAction(statement, TODAY)).toBeNull();
  });

  it("tahmin penceresi dışında bağlı olay yok, eylem de yok", () => {
    const short = buildForecast(data, TODAY, 10);
    const p = dayDetail(data, short, "2027-01-15", TODAY).planned[0]!;
    expect(plannedAction(p, TODAY)).toBeNull();
  });
});
