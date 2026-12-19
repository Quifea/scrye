/**
 * Builds recurring item summaries, card installments, monthly and yearly ledgers, and
 * daily spending totals. Transactions count on their dates, with installments allocated
 * by month. Statements and variable allowances are excluded from the ledger tables.
 * A transaction matching itemId and planned settles that occurrence. Unpaid occurrences
 * belong to their scheduled month, including past months. Future transactions are pending.
 * Card refunds are excluded from cash income and do not offset expense totals.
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

/** Stable key for uncategorized entries. categoryLabel localizes it for display. */
export const UNCATEGORIZED = "Kategorisiz";

/** Returns the localized display label for the uncategorized row. */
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

/** Displays payment method based on the account type. */
function payMethodOf(data: ScryeData, id: string | undefined): PayMethod | undefined {
  return methodOfAccount(data.accounts, id);
}

function categoryKey(name: string): string {
  return name.toLocaleLowerCase("tr");
}

function categoryName(name: string | undefined): string {
  return name?.trim() || UNCATEGORIZED;
}

/** Expands the rule, returning no occurrences if the rule is invalid. */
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

// ---------- Groups ----------

export type Group = "income" | ItemGroup | "regular" | "once";

export const GROUPS: readonly Group[] = [
  "income",
  "subscription",
  "bill",
  "installment",
  "regular",
  "once",
];

/** Uses income first, then the explicit group, then infers a group from the rule. */
export function groupOf(item: RuleItem): Group {
  if (item.kind === "income") return "income";
  if (item.group) return item.group;
  if (item.rule.count) return "installment";
  if (item.rule.freq === "once") return "once";
  return "regular";
}

/** Average monthly cost in minor currency units before exceptions. */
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

// ---------- Recurring items ----------

export type RecurringStatus = "active" | "ended" | "upcoming";

export interface RecurringRow {
  item: RuleItem;
  group: Group;
  status: RecurringStatus;
  /** Actual date of the next unpaid occurrence, including today. */
  next?: IsoDate;
  nextAmount?: Kurus;
  /** Average monthly cost, or zero when inactive. */
  monthly: Kurus;
  /** Total over the next 12 months, including exceptions. */
  yearly: Kurus;
  /** Unpaid occurrences remaining for rules with count or end, including today's. */
  remaining?: { count: number; amount: Kurus; last: IsoDate };
  /** Paid or elapsed occurrence count for rules with count. */
  paidCount?: number;
  /** Payment method inferred from the account type, if present. */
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
  // Due card occurrences are charged automatically and count as paid.
  const onCard = item.accountId !== undefined && cardIds(data).has(item.accountId);
  const isPaid = (o: Occurrence) =>
    settled.has(`${item.id}|${o.nominal}`) || (onCard && o.date <= today);

  try {
    const yearEnd = addDays(addMonths(today, 12), -1);
    const yearly = sumMoney(expand(item.rule, today, yearEnd).map((o) => amountOf(item, o)));

    // Request extra occurrences to skip recorded payments.
    const paidCount = data.transactions.filter((t) => t.itemId === item.id && t.planned).length;
    // Request one extra occurrence because today's card charge counts as paid.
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
      // Overdue unpaid occurrences still count toward the remaining balance.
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
 * Summarizes each item's status, next date, costs, and remaining installments.
 * Sorts active, upcoming, then finished items by next date within each group.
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

/** Returns totals for every group, using active and upcoming rows. */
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

// ---------- Card installments ----------

export interface InstallmentPurchase {
  tx: Transaction;
  name: string;
  total: Kurus;
  count: number;
  /** First installment amount. The final installment carries the remainder. */
  per: Kurus;
  /** Number of installments due through today. */
  paid: number;
  remainingAmount: Kurus;
  nextDue?: IsoDate;
  lastDue: IsoDate;
  /** Purchase payment method inferred from the account type, if present. */
  method?: PayMethod;
}

/** Uses statement due dates when a card cycle exists, otherwise monthly purchase dates. */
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
      // Use monthly purchase dates if the card cycle is invalid.
    }
  }
  return Array.from({ length: count }, (_, i) => addMonths(t.date, i));
}

/** Lists installment expenses, with ongoing plans first in next-payment order. */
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

// ---------- Monthly Ledger ----------

export interface Cell {
  actual: Kurus;
  pending: Kurus;
  expected: Kurus;
}

export interface LedgerRow extends Cell {
  category: string;
  budget?: Kurus;
  over: boolean;
  /** Names of items with an occurrence this month. */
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
 * Groups monthly income and expenses by category. Actuals use transactions through today.
 * Pending includes unpaid occurrences and future transactions. Installments count in their
 * allocated months and recurring card items count on their scheduled dates.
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
      // Count due card occurrences as automatically charged.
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

// ---------- Year grid ----------

export interface GridRow {
  category: string;
  /** Twelve months. */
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
 * Uses the same actual plus pending totals as the monthly Ledger, including unpaid past
 * occurrences. Rows with only zero amounts are omitted.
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
      // Use the monthly Ledger's expected totals, including unpaid past occurrences.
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

// ---------- Daily spending ----------

export interface DailySpending {
  today: Kurus;
  /** Monday through today. */
  week: Kurus;
  /** Start of the month through today. */
  month: Kurus;
  todayList: Transaction[];
  /** Daily spending allowance through month-end, rounded down and clamped to zero. */
  allowance?: Kurus;
  /** Days through month-end, including today. */
  daysLeft: number;
  installmentsThisMonth: number;
}

/**
 * Tracks unlinked expenses. Installment purchases are excluded from budget totals but
 * remain in today's list so they can be undone. installmentsThisMonth counts those purchases.
 */
export function dailySpending(data: ScryeData, today: IsoDate): DailySpending {
  const free = data.transactions.filter((t) => t.kind === "expense" && !t.itemId);
  // Match variableSpent by excluding installment purchases from variable spending.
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
    // Use the forecast's variableSpent calculation.
    result.allowance = Math.floor(Math.max(0, budget - variableSpent(data, today)) / daysLeft);
  }
  return result;
}

/** Transactions and installment shares for an expanded monthly category row. */
export interface MonthEntry {
  date: IsoDate;
  tx: Transaction;
  amount: Kurus;
  /** Installment share label, such as "2/6". */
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

/** Monthly movements ordered by newest date first, then by ID within each date. */
export interface MonthMovements {
  /** Actual income and expenses by transaction date, with full installment purchase amounts. */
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

// ---------- Ledger activity feed ----------

/** Done means realized. Planned is due today or later. Overdue is past due and unpaid. */
export type FeedStatus = "done" | "planned" | "overdue";

export interface FeedEntry {
  /** Stable key based on transaction ID and installment, or item ID and nominal date. */
  key: string;
  date: IsoDate;
  kind: "income" | "expense";
  /** Signed amount, positive for income and negative for expenses. */
  amount: Kurus;
  /** Category name, or UNCATEGORIZED if absent. */
  category: string;
  /** Item name or transaction note. A blank value displays the category instead. */
  name: string;
  accountId?: string;
  status: FeedStatus;
  /** Recorded transaction opened for editing from the row. */
  tx?: Transaction;
  /** Recurring item ID for a planned occurrence. */
  itemId?: string;
  /** Nominal date before rescheduling, used to link a payment to the planned occurrence. */
  nominal?: IsoDate;
  /** Installment share label, such as "2/6". */
  part?: string;
}

export interface FeedDay {
  date: IsoDate;
  entries: FeedEntry[];
  /** Signed total for the day. */
  net: Kurus;
}

export interface MonthFeed {
  /** Pending and overdue rows in ascending date order. */
  planned: FeedEntry[];
  plannedNet: Kurus;
  /** Actuals with newest dates first. */
  days: FeedDay[];
}

/**
 * Combines recorded transactions with unpaid occurrences using monthly Ledger rules.
 * Installments count in their allocated months and due card expenses count as charged.
 * Future transactions are pending. Recorded card refunds remain visible as movements.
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
        // Due card occurrences are charged automatically.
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
 * Finds the forecast event for the payment flow. Only unrealized recurring items
 * outside card accounts are eligible.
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

/** Shows the one-click payment action for due or overdue occurrences, matching the calendar. */
export function feedPayable(e: FeedEntry, today: IsoDate): boolean {
  const event = feedEvent(e, today);
  return event !== undefined && quickPayable(event, today);
}

/** Filters for all movements, income, expenses, or planned activity. */
export type FeedFilter = "all" | "income" | "expense" | "planned";

export const FEED_FILTERS: readonly FeedFilter[] = ["all", "income", "expense", "planned"];

/** Drops empty days and recalculates daily and pending net amounts after filtering. */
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
