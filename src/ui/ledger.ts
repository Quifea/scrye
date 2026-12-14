/**
 * Defter yardımcıları: tekrarlı kalem listesi (abonelik, fatura, taksit…), kart taksitleri,
 * aylık gelir-gider tablosu, yıl ızgarası ve günlük harcama. React bilmez; testleri
 * ledger.test.ts.
 *
 * Sayım semantiği `dashboard.ts` `categoryBreakdown` ile aynıdır: işlem harcama tarihinde
 * sayılır; taksitli alımda her taksit kendi ayında (harcama günü + i ay), kart ekstresi ayrıca
 * sayılmaz; bir tekrar `itemId + planned` ile eşleşen işlem varsa ödenmiştir ve bir daha
 * sayılmaz. Değişken bütçe payı hiçbir tabloya girmez.
 *
 * Kararlar (belirsiz noktalar):
 *   - Ödenmemiş tekrar, tarihi hangi ayda ise o ayın "bekleyen"idir; geçmiş aylar dahil.
 *     (Pano tahmini yalnız bu ayın başından geriye bakar; geçmiş ayda fark bundandır.)
 *   - İleri tarihli işlem "bekleyen"e girer (categoryBreakdown'daki gibi).
 *   - Karttaki gelir (iade) işlemi ve karttaki gelir kalemi nakit gelir sayılmaz (monthPlanActual
 *     gibi); gider tablosundan da düşülmez.
 *   - Kalan tekrarlar (`remaining`) bugün dahil, bugünden itibaren ödenmemiş olanlardır; böylece
 *     `paidCount + remaining.count` kuraldaki (atlanmamış) tekrar sayısına eşittir.
 *   - `next` ödenmiş tekrarı atlar (bugünkü ödenmişse sonraki gösterilir).
 *   - Günlük harcamada "bu ay serbest harcama", taksitli alımı tam tutarıyla içerir
 *     (günlük pay ise tahminle aynı `variableSpent` kuralını kullanır: taksitli alım düşmez).
 */
import {
  addDays,
  addMonths,
  chargeSchedule,
  diffDays,
  endOfMonth,
  expand,
  nextOccurrences,
  splitInstallments,
  sumMoney,
  weekday,
  type ForecastEvent,
  type IsoDate,
  type Kurus,
  type Occurrence,
} from "@/core";
import type { ItemGroup, RuleItem, ScryeData, Transaction } from "@/storage";
import { getLang, t as dictOf, type Lang } from "@/i18n";
import { cardCycleOf, quickPayable, variableSpent } from "./model";
import { methodOfAccount, type PayMethod } from "./payMethod";

/**
 * Kategorisi olmayan kayıtların satırı. Hesaplarda sabit bir anahtardır (dil değişince satırlar
 * karışmasın); ekranda `categoryLabel` ile dile çevrilir.
 */
export const UNCATEGORIZED = "Kategorisiz";

/** Satır adının ekrandaki hali: kategorisiz satır arayüz dilinde yazılır. */
export function categoryLabel(name: string, lang: Lang = getLang()): string {
  return name === UNCATEGORIZED ? dictOf(lang).categories.uncategorized : name;
}

const FAR_PAST: IsoDate = "1900-01-01";
const FAR_FUTURE: IsoDate = "9998-12-31";

function cardIds(data: ScryeData): Set<string> {
  return new Set(data.accounts.filter((a) => cardCycleOf(a)).map((a) => a.id));
}

function settledKeys(data: ScryeData): Set<string> {
  return new Set(
    data.transactions.flatMap((t) => (t.itemId && t.planned ? [`${t.itemId}|${t.planned}`] : [])),
  );
}

/** Satırda hesap adı değil ödeme yolu (Nakit / Kart / Kredi) gösterilir. */
function payMethodOf(data: ScryeData, id: string | undefined): PayMethod | undefined {
  return methodOfAccount(data.accounts, id);
}

function categoryKey(name: string): string {
  return name.toLocaleLowerCase("tr");
}

function categoryName(name: string | undefined): string {
  return name?.trim() || UNCATEGORIZED;
}

/** Kuralın tekrarları; kural bozuksa boş. */
function safeExpand(item: RuleItem, from: IsoDate, to: IsoDate): Occurrence[] {
  try {
    return expand(item.rule, from, to);
  } catch {
    return [];
  }
}

function amountOf(item: RuleItem, o: Occurrence): Kurus {
  return o.amount ?? item.amount;
}

// ---------- grup ----------

export type Group = "income" | ItemGroup | "regular" | "once";

export const GROUPS: readonly Group[] = [
  "income",
  "subscription",
  "bill",
  "installment",
  "regular",
  "once",
];

/** Kalemin görünen grubu: gelir; değilse dosyadaki grup; yoksa kuraldan çıkarılır. */
export function groupOf(item: RuleItem): Group {
  if (item.kind === "income") return "income";
  if (item.group) return item.group;
  if (item.rule.count) return "installment";
  if (item.rule.freq === "once") return "once";
  return "regular";
}

/** Ortalama aylık yük (pozitif kuruş). İstisnalar yok sayılır. */
export function monthlyEquivalent(item: RuleItem): Kurus {
  const { rule, amount } = item;
  const interval = rule.interval && rule.interval > 0 ? rule.interval : 1;
  switch (rule.freq) {
    case "weekly": {
      const days = rule.weekdays?.length ? new Set(rule.weekdays).size : 1;
      return Math.round((amount * days * 52) / (12 * interval));
    }
    case "monthly": {
      const days = rule.monthDays?.length ? new Set(rule.monthDays).size : 1;
      return Math.round((amount * days) / interval);
    }
    case "yearly":
      return Math.round(amount / (12 * interval));
    case "once":
      return 0;
  }
}

// ---------- tekrarlı kalemler ----------

export type RecurringStatus = "active" | "ended" | "upcoming";

export interface RecurringRow {
  item: RuleItem;
  group: Group;
  status: RecurringStatus;
  /** Bugün dahil ödenmemiş sonraki tekrarın gerçek tarihi. */
  next?: IsoDate;
  nextAmount?: Kurus;
  /** Ortalama aylık yük; aktif değilse 0. */
  monthly: Kurus;
  /** Bugünden itibaren 12 ay içindeki tekrarların toplamı (istisnalar dahil). */
  yearly: Kurus;
  /** Yalnız `count` ya da `end` varsa: bugün dahil kalan ödenmemiş tekrarlar. */
  remaining?: { count: number; amount: Kurus; last: IsoDate };
  /** Yalnız `count` varsa: ödenmiş ya da tarihi geçmiş tekrar sayısı. */
  paidCount?: number;
  /** Kalemin ödeme yolu (hesabın türünden); hesapsızsa yok. */
  method?: PayMethod;
}

const STATUS_ORDER: Record<RecurringStatus, number> = { active: 0, upcoming: 1, ended: 2 };

function recurringRow(
  data: ScryeData,
  item: RuleItem,
  today: IsoDate,
  settled: Set<string>,
): RecurringRow {
  const base: RecurringRow = {
    item,
    group: groupOf(item),
    status: "ended",
    monthly: 0,
    yearly: 0,
  };
  const method = payMethodOf(data, item.accountId);
  if (method !== undefined) base.method = method;
  // Karta bağlı kalem kendiliğinden çekilir (Faz 5 kararı): günü gelen tekrar ödenmiş sayılır.
  const onCard = item.accountId !== undefined && cardIds(data).has(item.accountId);
  const isPaid = (o: Occurrence) =>
    settled.has(`${item.id}|${o.nominal}`) || (onCard && o.date <= today);

  try {
    const yearEnd = addDays(addMonths(today, 12), -1);
    const yearly = sumMoney(expand(item.rule, today, yearEnd).map((o) => amountOf(item, o)));

    // Ödenmemiş ilk tekrar: ödenmişler kadar fazlasını iste.
    const paidCount = data.transactions.filter((t) => t.itemId === item.id && t.planned).length;
    // Kart kalemi bugünkü tekrarı kendiliğinden ödenmiş sayar: bir fazlasını iste.
    const upcoming = nextOccurrences(item.rule, today, paidCount + (onCard ? 2 : 1));
    const next = upcoming.find((o) => !isPaid(o));
    const hasAny = upcoming.length > 0;

    const row: RecurringRow = { ...base, yearly };
    row.status = !hasAny ? "ended" : item.rule.start > today ? "upcoming" : "active";
    if (row.status === "active") row.monthly = monthlyEquivalent(item);
    if (next) {
      row.next = next.date;
      row.nextAmount = amountOf(item, next);
    }

    if (item.rule.count !== undefined || item.rule.end !== undefined) {
      const all = expand(item.rule, FAR_PAST, FAR_FUTURE);
      // Gecikmiş ama ödenmemiş tekrarlar da kalan sayılır; ödendi kabul edilmez.
      const left = all.filter((o) => !isPaid(o));
      const last = left.at(-1)?.date ?? all.at(-1)?.date;
      if (last !== undefined) {
        row.remaining = {
          count: left.length,
          amount: sumMoney(left.map((o) => amountOf(item, o))),
          last,
        };
      }
      if (item.rule.count !== undefined) row.paidCount = all.length - left.length;
    }
    return row;
  } catch {
    return base;
  }
}

/**
 * Her kalem için bir satır: durum, sonraki tekrar, aylık/yıllık yük, kalan taksitler.
 * Sıra: aktif, yaklaşan, bitmiş; her birinde sonraki tarih artan.
 */
export function recurringList(data: ScryeData, today: IsoDate): RecurringRow[] {
  const settled = settledKeys(data);
  return data.items
    .map((item) => recurringRow(data, item, today, settled))
    .sort((a, b) => {
      const s = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
      if (s !== 0) return s;
      const an = a.next ?? "9999-99-99";
      const bn = b.next ?? "9999-99-99";
      if (an !== bn) return an < bn ? -1 : 1;
      return a.item.name.localeCompare(b.item.name, "tr");
    });
}

export interface GroupTotal {
  count: number;
  monthly: Kurus;
  yearly: Kurus;
}

/** Grup başına toplam (yalnız aktif ve yaklaşan satırlar); her grup anahtarı vardır. */
export function groupTotals(rows: readonly RecurringRow[]): Record<Group, GroupTotal> {
  const totals = Object.fromEntries(
    GROUPS.map((g) => [g, { count: 0, monthly: 0, yearly: 0 }]),
  ) as Record<Group, GroupTotal>;
  for (const row of rows) {
    if (row.status === "ended") continue;
    const t = totals[row.group];
    if (row.status === "active") t.count++;
    t.monthly = sumMoney([t.monthly, row.monthly]);
    t.yearly = sumMoney([t.yearly, row.yearly]);
  }
  return totals;
}

// ---------- kart taksitleri ----------

export interface InstallmentPurchase {
  tx: Transaction;
  name: string;
  total: Kurus;
  count: number;
  /** İlk taksit (splitInstallments; kalan kuruş son taksitte). */
  per: Kurus;
  /** Son ödeme günü bugüne kadar (dahil) gelmiş taksit sayısı. */
  paid: number;
  remainingAmount: Kurus;
  nextDue?: IsoDate;
  lastDue: IsoDate;
  /** Alımın ödeme yolu (hesabın türünden); hesapsızsa yok. */
  method?: PayMethod;
}

/** Taksitlerin son ödeme günleri: kart döngüsü varsa ekstrelerden, yoksa harcama gününden aylık. */
function installmentDues(data: ScryeData, t: Transaction, count: number): IsoDate[] {
  const account = t.accountId ? data.accounts.find((a) => a.id === t.accountId) : undefined;
  const cycle = account && cardCycleOf(account);
  if (cycle) {
    try {
      return chargeSchedule(cycle, {
        id: t.id,
        name: t.note || "",
        date: t.date,
        amount: t.amount,
        installments: count,
      }).map((line) => line.statement.due);
    } catch {
      // Bozuk döngü: aylık yedeğe düş.
    }
  }
  return Array.from({ length: count }, (_, i) => addMonths(t.date, i));
}

/** Taksitli gider işlemleri; bitmişler dahil. Devam edenler önce (sonraki ödeme artan). */
export function cardInstallments(
  data: ScryeData,
  today: IsoDate,
  lang: Lang = getLang(),
): InstallmentPurchase[] {
  const list: InstallmentPurchase[] = [];
  for (const t of data.transactions) {
    if (t.kind !== "expense" || !t.installments || t.installments <= 1) continue;
    const count = t.installments;
    const shares = splitInstallments(t.amount, count);
    const dues = installmentDues(data, t, count);
    const paid = dues.filter((d) => d <= today).length;
    const p: InstallmentPurchase = {
      tx: t,
      name: t.note || t.category || dictOf(lang).ledger.installmentPurchase,
      total: t.amount,
      count,
      per: shares[0] ?? 0,
      paid,
      remainingAmount: sumMoney(shares.filter((_, i) => (dues[i] ?? "") > today)),
      lastDue: dues.at(-1) ?? t.date,
    };
    const nextDue = dues.find((d) => d > today);
    if (nextDue !== undefined) p.nextDue = nextDue;
    const method = payMethodOf(data, t.accountId);
    if (method !== undefined) p.method = method;
    list.push(p);
  }
  return list.sort((a, b) => {
    const aDone = a.paid >= a.count ? 1 : 0;
    const bDone = b.paid >= b.count ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    if (!aDone) {
      const an = a.nextDue ?? "";
      const bn = b.nextDue ?? "";
      if (an !== bn) return an < bn ? -1 : 1;
    } else if (a.lastDue !== b.lastDue) {
      return a.lastDue > b.lastDue ? -1 : 1;
    }
    return a.name.localeCompare(b.name, "tr");
  });
}

// ---------- aylık defter ----------

export interface Cell {
  actual: Kurus;
  pending: Kurus;
  expected: Kurus;
}

export interface LedgerRow extends Cell {
  category: string;
  budget?: Kurus;
  over: boolean;
  /** Bu ayda tekrarı olan kalemlerin adları. */
  items: string[];
}

export interface MonthLedger {
  income: LedgerRow[];
  expense: LedgerRow[];
  totals: { income: Cell; expense: Cell; net: Cell };
}

class RowSet {
  private rows = new Map<string, LedgerRow>();

  row(name: string | undefined): LedgerRow {
    const category = categoryName(name);
    const key = categoryKey(category);
    let found = this.rows.get(key);
    if (!found) {
      found = { category, actual: 0, pending: 0, expected: 0, over: false, items: [] };
      this.rows.set(key, found);
    }
    return found;
  }

  finish(budgets?: Record<string, Kurus>): LedgerRow[] {
    if (budgets) {
      for (const [name, limit] of Object.entries(budgets)) {
        const row = this.row(name);
        row.budget = limit;
      }
    }
    const rows = [...this.rows.values()];
    for (const r of rows) {
      r.expected = r.actual + r.pending;
      r.over = r.budget !== undefined && r.expected > r.budget;
    }
    return rows.sort(
      (a, b) => b.expected - a.expected || a.category.localeCompare(b.category, "tr"),
    );
  }
}

function cellOf(rows: readonly LedgerRow[]): Cell {
  const actual = sumMoney(rows.map((r) => r.actual));
  const pending = sumMoney(rows.map((r) => r.pending));
  return { actual, pending, expected: actual + pending };
}

/**
 * Ayın gelir-gider tablosu, kategoriye göre. actual: ayda bugüne kadar tarihli işlemler
 * (taksitli alımda her taksit kendi ayında); pending: aydaki ödenmemiş tekrarlar (gecikmiş
 * olanlar dahil, kart kalemleri tekrar gününde) ve ileri tarihli işlemler. `ym`: "2026-12".
 */
export function monthLedger(data: ScryeData, ym: string, today: IsoDate): MonthLedger {
  const first = `${ym}-01`;
  const last = endOfMonth(first);
  const cards = cardIds(data);
  const settled = settledKeys(data);
  const itemCategory = new Map(data.items.map((i) => [i.id, i.category]));
  const income = new RowSet();
  const expense = new RowSet();

  for (const t of data.transactions) {
    const category = t.category ?? (t.itemId ? itemCategory.get(t.itemId) : undefined);
    if (t.kind === "income") {
      if (t.accountId && cards.has(t.accountId)) continue;
      if (!t.date.startsWith(ym)) continue;
      const row = income.row(category);
      if (t.date <= today) row.actual += t.amount;
      else row.pending += t.amount;
      continue;
    }
    const shares =
      t.installments && t.installments > 1
        ? splitInstallments(t.amount, t.installments)
        : [t.amount];
    shares.forEach((amount, i) => {
      const date = i === 0 ? t.date : addMonths(t.date, i);
      if (!date.startsWith(ym)) return;
      const row = expense.row(category);
      if (date <= today) row.actual += amount;
      else row.pending += amount;
    });
  }

  for (const item of data.items) {
    const isIncome = item.kind === "income";
    if (isIncome && item.accountId && cards.has(item.accountId)) continue;
    const occurrences = safeExpand(item, first, last);
    if (occurrences.length === 0) continue;
    const row = (isIncome ? income : expense).row(item.category);
    if (!row.items.includes(item.name)) row.items.push(item.name);
    const onCard = item.accountId !== undefined && cards.has(item.accountId);
    for (const o of occurrences) {
      if (settled.has(`${item.id}|${o.nominal}`)) continue;
      // Kart kalemi günü gelince kendiliğinden çekilmiş sayılır.
      if (onCard && o.date <= today) row.actual += amountOf(item, o);
      else row.pending += amountOf(item, o);
    }
  }

  const budgets = data.config.budgets;
  const incomeRows = income.finish();
  const expenseRows = expense.finish(budgets && Object.keys(budgets).length ? budgets : undefined);
  const incomeCell = cellOf(incomeRows);
  const expenseCell = cellOf(expenseRows);
  return {
    income: incomeRows,
    expense: expenseRows,
    totals: {
      income: incomeCell,
      expense: expenseCell,
      net: {
        actual: incomeCell.actual - expenseCell.actual,
        pending: incomeCell.pending - expenseCell.pending,
        expected: incomeCell.expected - expenseCell.expected,
      },
    },
  };
}

// ---------- yıl ızgarası ----------

export interface GridRow {
  category: string;
  /** 12 ay. */
  values: Kurus[];
  total: Kurus;
}

export type MonthKind = "past" | "current" | "future";

export interface YearGrid {
  /** "2026-01" … "2026-12" */
  months: string[];
  income: GridRow[];
  expense: GridRow[];
  totals: { income: Kurus[]; expense: Kurus[]; net: Kurus[]; cumulative: Kurus[] };
  kind: MonthKind[];
}

/**
 * Yılın 12 aylık tablosu: her ay monthLedger'ın beklenen değeri (gerçekleşen + bekleyen;
 * geçmiş ayda bekleyen ödenmemiş demektir), böylece aya tıklayınca açılan tabloyla aynıdır.
 * Hepsi sıfır olan satır (ör. yalnız bütçesi olan kategori) yer almaz.
 */
export function yearGrid(data: ScryeData, year: number, today: IsoDate): YearGrid {
  const months = Array.from(
    { length: 12 },
    (_, i) => `${String(year).padStart(4, "0")}-${String(i + 1).padStart(2, "0")}`,
  );
  const current = today.slice(0, 7);
  const kind: MonthKind[] = months.map((m) =>
    m < current ? "past" : m === current ? "current" : "future",
  );
  const income = new Map<string, GridRow>();
  const expense = new Map<string, GridRow>();
  const add = (target: Map<string, GridRow>, rows: LedgerRow[], i: number) => {
    for (const r of rows) {
      // Ay tablosuyla aynı: her ay beklenen (geçmiş ayda bekleyen = ödenmemiş).
      const value = r.expected;
      const key = categoryKey(r.category);
      let row = target.get(key);
      if (!row) {
        row = { category: r.category, values: Array.from({ length: 12 }, () => 0), total: 0 };
        target.set(key, row);
      }
      row.values[i] = (row.values[i] ?? 0) + value;
    }
  };
  months.forEach((m, i) => {
    const ledger = monthLedger(data, m, today);
    add(income, ledger.income, i);
    add(expense, ledger.expense, i);
  });

  const finish = (target: Map<string, GridRow>): GridRow[] =>
    [...target.values()]
      .map((r) => ({ ...r, total: sumMoney(r.values) }))
      .filter((r) => r.values.some((v) => v !== 0))
      .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category, "tr"));
  const incomeRows = finish(income);
  const expenseRows = finish(expense);
  const column = (rows: GridRow[], i: number) => sumMoney(rows.map((r) => r.values[i] ?? 0));
  const incomeTotals = months.map((_, i) => column(incomeRows, i));
  const expenseTotals = months.map((_, i) => column(expenseRows, i));
  const net = months.map((_, i) => (incomeTotals[i] ?? 0) - (expenseTotals[i] ?? 0));
  let running = 0;
  const cumulative = net.map((n) => (running += n));
  return {
    months,
    income: incomeRows,
    expense: expenseRows,
    totals: { income: incomeTotals, expense: expenseTotals, net, cumulative },
    kind,
  };
}

// ---------- günlük harcama ----------

export interface DailySpending {
  today: Kurus;
  /** Pazartesiden bugüne. */
  week: Kurus;
  /** Ayın başından bugüne. */
  month: Kurus;
  todayList: Transaction[];
  /** Değişken bütçe varsa: ay sonuna kadar günlük harcanabilir (aşağı yuvarlı, ≥ 0). */
  allowance?: Kurus;
  /** Ay sonuna kalan gün, bugün dahil. */
  daysLeft: number;
  installmentsThisMonth: number;
}

/**
 * Kaleme bağlı olmayan giderler (serbest harcama). Taksitli alım toplamlara girmez (değişken
 * bütçeden düşmez, Düzenli → Taksitler'de izlenir); bugünün listesinde yine görünür ki geri
 * alınabilsin. `installmentsThisMonth`: bu ay yapılan taksitli alım sayısı.
 */
export function dailySpending(data: ScryeData, today: IsoDate): DailySpending {
  const free = data.transactions.filter((t) => t.kind === "expense" && !t.itemId);
  // variableSpent ile aynı süzgeç: taksit alanı olan alım değişken harcama değildir.
  const plain = free.filter((t) => !t.installments);
  const monday = addDays(today, -(weekday(today) - 1));
  const monthStart = `${today.slice(0, 7)}-01`;
  const between = (from: IsoDate) =>
    sumMoney(plain.filter((t) => t.date >= from && t.date <= today).map((t) => t.amount));
  const todayList = free.filter((t) => t.date === today);
  const daysLeft = diffDays(today, endOfMonth(today)) + 1;
  const result: DailySpending = {
    today: between(today),
    week: between(monday),
    month: between(monthStart),
    todayList,
    daysLeft,
    installmentsThisMonth: free.filter(
      (t) => t.installments && t.installments > 1 && t.date >= monthStart && t.date <= today,
    ).length,
  };
  const budget = data.config.variableBudget;
  if (budget !== undefined) {
    // Tahminle aynı kural (variableSpent).
    result.allowance = Math.floor(Math.max(0, budget - variableSpent(data, today)) / daysLeft);
  }
  return result;
}

/** Ay tablosunda açılan satırın kayıtları: işlemler ve bu aya düşen taksit payları. */
export interface MonthEntry {
  date: IsoDate;
  tx: Transaction;
  amount: Kurus;
  /** Taksit payıysa "2/6". */
  part?: string;
}

export function monthEntries(
  data: ScryeData,
  ym: string,
  kind: "income" | "expense",
  category: string,
): MonthEntry[] {
  const cards = cardIds(data);
  const itemCategory = new Map(data.items.map((i) => [i.id, i.category]));
  const key = categoryKey(categoryName(category));
  const out: MonthEntry[] = [];
  for (const t of data.transactions) {
    if (t.kind !== kind) continue;
    if (kind === "income" && t.accountId && cards.has(t.accountId)) continue;
    const name = t.category ?? (t.itemId ? itemCategory.get(t.itemId) : undefined);
    if (categoryKey(categoryName(name)) !== key) continue;
    const n = kind === "expense" && t.installments && t.installments > 1 ? t.installments : 1;
    const shares = n > 1 ? splitInstallments(t.amount, n) : [t.amount];
    shares.forEach((amount, i) => {
      const date = i === 0 ? t.date : addMonths(t.date, i);
      if (!date.startsWith(ym)) return;
      out.push(n > 1 ? { date, tx: t, amount, part: `${i + 1}/${n}` } : { date, tx: t, amount });
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** Defter > Hareketler: ayın işlemleri, en yeni gün önce; gün içinde kimlik sırası. */
export interface MonthMovements {
  /** Gerçekleşen gelir ve gider toplamı (işlem tarihine göre, taksit bölünmeden). */
  income: Kurus;
  expense: Kurus;
  days: { date: IsoDate; txs: Transaction[] }[];
}

export function monthMovements(data: ScryeData, ym: string): MonthMovements {
  const list = data.transactions
    .filter((t) => t.date.startsWith(ym))
    .sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : b.date.localeCompare(a.date)));
  const days: MonthMovements["days"] = [];
  for (const t of list) {
    const last = days.at(-1);
    if (last?.date === t.date) last.txs.push(t);
    else days.push({ date: t.date, txs: [t] });
  }
  return {
    income: sumMoney(list.filter((t) => t.kind === "income").map((t) => t.amount)),
    expense: sumMoney(list.filter((t) => t.kind === "expense").map((t) => t.amount)),
    days,
  };
}

// ---------- Defter > Hareketler akışı ----------

/** done: gerçekleşti. planned: bugün ya da sonrası, bekliyor. overdue: günü geçti, işaretlenmedi. */
export type FeedStatus = "done" | "planned" | "overdue";

export interface FeedEntry {
  /** Kararlı anahtar: işlemde `tx:<id>[:<taksit>]`, tekrarda `item:<id>|<nominal>`. */
  key: string;
  date: IsoDate;
  kind: "income" | "expense";
  /** İşaretli: gelir +, gider −. */
  amount: Kurus;
  /** Kategori adı; yoksa `UNCATEGORIZED`. */
  category: string;
  /** Kalem adı ya da işlemin notu; yoksa boş (ekran kategoriyi yazar). */
  name: string;
  accountId?: string;
  status: FeedStatus;
  /** Kayıtlı işlemse kendisi (satıra tıklayınca düzenlenir). */
  tx?: Transaction;
  /** Planlı tekrarsa kalemin kimliği. */
  itemId?: string;
  /** Planlı tekrarsa tekrarın kayma öncesi (nominal) tarihi; ödeme işareti buna bağlanır. */
  nominal?: IsoDate;
  /** Taksit payıysa "2/6". */
  part?: string;
}

export interface FeedDay {
  date: IsoDate;
  entries: FeedEntry[];
  /** Günün işaretli toplamı. */
  net: Kurus;
}

export interface MonthFeed {
  /** Gerçekleşmemiş satırlar (bekleyen ve gecikmiş), tarihe göre artan. */
  planned: FeedEntry[];
  plannedNet: Kurus;
  /** Gerçekleşenler, en yeni gün önce. */
  days: FeedDay[];
}

/**
 * Ayın hareket akışı: kayıtlı işlemler ve ödenmemiş planlı tekrarlar tek listede. Sayım
 * `monthLedger` ile aynıdır, böylece akışın toplamı Defter'in ay tablosunu tutar: taksitli alımda
 * her taksit kendi ayında (pay olarak), ödenmiş tekrar bir daha görünmez, karta bağlı kalem günü
 * gelince kendiliğinden çekilmiş (gerçekleşen) sayılır, karttaki gelir kalemi akışa girmez.
 * İleri tarihli işlem bekleyendir. Karttaki gelir işlemi (iade) kayıtlı hareket olarak görünür.
 */
export function monthFeed(data: ScryeData, ym: string, today: IsoDate): MonthFeed {
  const first = `${ym}-01`;
  const last = endOfMonth(first);
  const cards = cardIds(data);
  const settled = settledKeys(data);
  const items = new Map(data.items.map((i) => [i.id, i]));
  const all: FeedEntry[] = [];

  for (const t of data.transactions) {
    const item = t.itemId ? items.get(t.itemId) : undefined;
    const category = categoryName(t.category ?? item?.category);
    const name = item?.name ?? t.note ?? "";
    const n = t.kind === "expense" && t.installments && t.installments > 1 ? t.installments : 1;
    const shares = n > 1 ? splitInstallments(t.amount, n) : [t.amount];
    shares.forEach((amount, i) => {
      const date = i === 0 ? t.date : addMonths(t.date, i);
      if (!date.startsWith(ym)) return;
      const entry: FeedEntry = {
        key: n > 1 ? `tx:${t.id}:${i + 1}` : `tx:${t.id}`,
        date,
        kind: t.kind,
        amount: t.kind === "income" ? amount : -amount,
        category,
        name,
        status: date <= today ? "done" : "planned",
        tx: t,
      };
      if (t.accountId) entry.accountId = t.accountId;
      if (n > 1) entry.part = `${i + 1}/${n}`;
      all.push(entry);
    });
  }

  for (const item of data.items) {
    const onCard = item.accountId !== undefined && cards.has(item.accountId);
    if (item.kind === "income" && onCard) continue;
    for (const o of safeExpand(item, first, last)) {
      if (settled.has(`${item.id}|${o.nominal}`)) continue;
      const amount = amountOf(item, o);
      const entry: FeedEntry = {
        key: `item:${item.id}|${o.nominal}`,
        date: o.date,
        kind: item.kind,
        amount: item.kind === "income" ? amount : -amount,
        category: categoryName(item.category),
        name: item.name,
        // Kart kalemi günü gelince kendiliğinden çekilir.
        status: onCard && o.date <= today ? "done" : o.date < today ? "overdue" : "planned",
        itemId: item.id,
        nominal: o.nominal,
      };
      if (item.accountId) entry.accountId = item.accountId;
      all.push(entry);
    }
  }

  const planned = all
    .filter((e) => e.status !== "done")
    .sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
  const done = all
    .filter((e) => e.status === "done")
    .sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key));
  const days: FeedDay[] = [];
  for (const e of done) {
    const lastDay = days.at(-1);
    if (lastDay?.date === e.date) lastDay.entries.push(e);
    else days.push({ date: e.date, entries: [e], net: 0 });
  }
  for (const d of days) d.net = sumMoney(d.entries.map((e) => e.amount));
  return { planned, plannedNet: sumMoney(planned.map((e) => e.amount)), days };
}

/**
 * Akıştaki planlı tekrarın tahmin olayı (Takvim'deki "Ödendi" ile aynı `paymentFor` akışına
 * verilir). Kayıtlı işlem ya da kart kalemi değilse, ya da zaten gerçekleşmişse `undefined`.
 */
export function feedEvent(e: FeedEntry, today: IsoDate): ForecastEvent | undefined {
  if (e.tx || !e.itemId || !e.nominal || e.status === "done") return undefined;
  return {
    itemId: e.itemId,
    name: e.name,
    kind: e.kind,
    amount: e.amount,
    nominal: e.nominal,
    date: e.date,
    overdue: e.date < today,
  };
}

/**
 * Satırda tek tıkla "Ödendi/Geldi" çıkar mı: Takvim'deki kuralla aynı (`quickPayable`), yalnız
 * günü gelmiş ya da geçmiş tekrar. İleri tarihli tekrar burada bugünün tarihiyle işaretlenmez.
 */
export function feedPayable(e: FeedEntry, today: IsoDate): boolean {
  const event = feedEvent(e, today);
  return event !== undefined && quickPayable(event, today);
}

/** Hareket süzgeci: tümü, yalnız gelir, yalnız gider ya da yalnız gerçekleşmemiş (planlı). */
export type FeedFilter = "all" | "income" | "expense" | "planned";

export const FEED_FILTERS: readonly FeedFilter[] = ["all", "income", "expense", "planned"];

/** Akışı süzer; boş kalan gün düşer, günlerin ve bekleyenlerin neti süzülene göre yeniden. */
export function filterFeed(feed: MonthFeed, filter: FeedFilter): MonthFeed {
  if (filter === "all") return feed;
  const keep = (e: FeedEntry) => (filter === "planned" ? e.status !== "done" : e.kind === filter);
  const planned = feed.planned.filter(keep);
  const days = feed.days
    .map((d) => {
      const entries = d.entries.filter(keep);
      return { date: d.date, entries, net: sumMoney(entries.map((e) => e.amount)) };
    })
    .filter((d) => d.entries.length > 0);
  return { planned, plannedNet: sumMoney(planned.map((e) => e.amount)), days };
}
