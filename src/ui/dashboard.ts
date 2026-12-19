/**
 * Dashboard calculations for monthly plans, actuals, estimates, category totals, and forecast
 * summaries. Also formats dates and months with locale-appropriate wording.
 */
import {
  addMonths,
  endOfMonth,
  expand,
  splitInstallments,
  parseIsoDate,
  sumMoney,
  type Forecast,
  type IsoDate,
  type Kurus,
} from "@/core";
import type { ScryeData, Transaction } from "@/storage";
import { getLang, t, type Lang } from "@/i18n";
import { cardCycleOf, moneyShort, shiftMonth } from "./model";

/** IDs of cards with statement and payment dates. */
function cardIds(data: ScryeData): Set<string> {
  return new Set(data.accounts.filter((a) => cardCycleOf(a)).map((a) => a.id));
}

function monthRange(month: string): { first: IsoDate; last: IsoDate } {
  const first = `${month}-01`;
  return { first, last: endOfMonth(first) };
}

/** Transactions in the month through today, inclusive. */
function pastInMonth(data: ScryeData, month: string, today: IsoDate): Transaction[] {
  return data.transactions.filter((t) => t.date.startsWith(month) && t.date <= today);
}

/** Positive totals for occurrences with cash dates in the month, including exceptions. */
function plannedTotals(data: ScryeData, month: string): { income: Kurus; expense: Kurus } {
  const { first, last } = monthRange(month);
  const income: Kurus[] = [];
  const expense: Kurus[] = [];
  const cards = cardIds(data);
  for (const item of data.items) {
    // Card refunds reduce the statement balance.
    if (item.kind === "income" && item.accountId && cards.has(item.accountId)) continue;
    for (const occurrence of expand(item.rule, first, last)) {
      (item.kind === "income" ? income : expense).push(occurrence.amount ?? item.amount);
    }
  }
  return { income: sumMoney(income), expense: sumMoney(expense) };
}

/**
 * Unmatched card expense occurrences due this month through today. The Ledger counts
 * these as automatically paid on the due date and treats future occurrences as planned.
 */
function cardItemOccurrences(
  data: ScryeData,
  month: string,
  today: IsoDate,
): { itemId: string; category: string | undefined; amount: Kurus; due: boolean }[] {
  const { first, last } = monthRange(month);
  const cards = cardIds(data);
  const settled = settledKeys(data);
  const out: { itemId: string; category: string | undefined; amount: Kurus; due: boolean }[] = [];
  for (const item of data.items) {
    if (item.kind !== "expense" || !item.accountId || !cards.has(item.accountId)) continue;
    for (const o of expand(item.rule, first, last)) {
      if (settled.has(`${item.id}|${o.nominal}`)) continue;
      out.push({
        itemId: item.id,
        category: item.category,
        amount: o.amount ?? item.amount,
        due: o.date <= today,
      });
    }
  }
  return out;
}

function settledKeys(data: ScryeData): Set<string> {
  return new Set(
    data.transactions.flatMap((t) => (t.itemId && t.planned ? [`${t.itemId}|${t.planned}`] : [])),
  );
}

function closingOf(forecast: Forecast, month: string): Kurus | null {
  return forecast.months.find((m) => m.month === month)?.closing ?? null;
}

// ---------- Plan vs. actual ----------

export interface MonthPlanActual {
  /** "2026-12" */
  month: string;
  income: { planned: Kurus; actual: Kurus };
  /** Positive amount in minor currency units. */
  expense: { planned: Kurus; paid: Kurus };
  /** Positive amount in minor currency units. */
  variable: { budget: Kurus; spent: Kurus };
  /** Forecast closing balance, or null if the month is outside the forecast. */
  closing: Kurus | null;
}

/**
 * The plan includes all occurrences with cash dates in the month, including exceptions.
 * Actuals count transactions through today. Linked expenses count as paid and unlinked
 * expenses as variable spending. Due card occurrences count as automatically paid.
 */
export function monthPlanActual(
  data: ScryeData,
  forecast: Forecast,
  month: string,
  today: IsoDate,
): MonthPlanActual {
  const planned = plannedTotals(data, month);
  const past = pastInMonth(data, month, today);
  const amounts = (pred: (t: Transaction) => boolean) =>
    sumMoney(past.filter(pred).map((t) => t.amount));
  return {
    month,
    income: {
      planned: planned.income,
      actual: amounts(
        (t) => t.kind === "income" && !(t.accountId && cardIds(data).has(t.accountId)),
      ),
    },
    expense: {
      planned: planned.expense,
      paid: sumMoney([
        amounts((t) => t.kind === "expense" && !!t.itemId),
        ...cardItemOccurrences(data, month, today)
          .filter((o) => o.due)
          .map((o) => o.amount),
      ]),
    },
    variable: {
      budget: data.config.variableBudget ?? 0,
      spent: amounts((t) => t.kind === "expense" && !t.itemId && !t.installments),
    },
    closing: closingOf(forecast, month),
  };
}

// ---------- Monthly estimate ----------

export interface MonthEstimate {
  month: string;
  /**
   * Opening balance is today's balance this month, the prior month's close for future
   * months, or null outside the forecast. Add income and subtract fixed and variable spending
   * to get the closing balance.
   */
  opening: Kurus | null;
  /**
   * Positive monthly income from forecast events, excluding occurrences already in the
   * opening balance. Outside the forecast, use scheduled occurrences.
   */
  income: Kurus;
  /**
   * Positive monthly expenses from forecast events, including due statements and future
   * transactions. Excludes occurrences already in the opening balance. Outside the forecast,
   * use scheduled occurrences.
   */
  fixedExpense: Kurus;
  /** Estimated monthly variable spending as a positive amount. */
  variable: Kurus;
  /** Variable spending inside the forecast window. This month uses the remaining allowance. */
  variableShare: Kurus;
  variableSource: "average" | "budget" | "none";
  /** Number of months in the average, or zero when the source is not "average". */
  averageMonths: number;
  /**
   * Positive totals for this month's occurrences recorded before the month began.
   * Their cash flows belong to the earlier month.
   */
  prepaid: { income: Kurus; expense: Kurus };
  closing: Kurus | null;
}

const AVERAGE_MONTHS = 3;

/** Average unlinked expenses over the last three full months, or null without enough history. */
function variableAverage(data: ScryeData, today: IsoDate): Kurus | null {
  const thisMonth = today.slice(0, 7);
  const since = `${shiftMonth(thisMonth, -AVERAGE_MONTHS)}-01`;
  if (!data.transactions.some((t) => t.date <= since)) return null;
  const totals: Kurus[] = [];
  for (let back = AVERAGE_MONTHS; back >= 1; back--) {
    const month = shiftMonth(thisMonth, -back);
    totals.push(
      sumMoney(
        data.transactions
          .filter(
            (t) => t.kind === "expense" && !t.itemId && !t.installments && t.date.startsWith(month),
          )
          .map((t) => t.amount),
      ),
    );
  }
  return Math.round(sumMoney(totals) / AVERAGE_MONTHS);
}

/**
 * Finds occurrences for the month whose payments were recorded before it began.
 * Occurrence dates reflect any schedule exceptions.
 */
export function prepaidInMonth(data: ScryeData, month: string): { income: Kurus; expense: Kurus } {
  const { first, last } = monthRange(month);
  const paidOn = new Map<string, IsoDate>();
  for (const t of data.transactions) {
    if (t.itemId && t.planned) paidOn.set(`${t.itemId}|${t.planned}`, t.date);
  }
  const income: Kurus[] = [];
  const expense: Kurus[] = [];
  for (const item of data.items) {
    for (const o of expand(item.rule, first, last)) {
      const date = paidOn.get(`${item.id}|${o.nominal}`);
      if (date === undefined || date >= first) continue;
      (item.kind === "income" ? income : expense).push(o.amount ?? item.amount);
    }
  }
  return { income: sumMoney(income), expense: sumMoney(expense) };
}

/**
 * Uses forecast cash flows to reconcile the opening and closing balances. Variable spending
 * uses the last three full months when available and the budget otherwise. This month's
 * estimate subtracts spending to date.
 * Prepayments are already in the opening balance. Card items affect cash at statement
 * payment. If the forecast does not reach month-end, use occurrences and omit balances.
 */
export function monthEstimate(
  data: ScryeData,
  forecast: Forecast,
  month: string,
  today: IsoDate,
): MonthEstimate {
  const budget = data.config.variableBudget;
  const average = variableAverage(data, today);
  let variable: Kurus = 0;
  let variableSource: MonthEstimate["variableSource"] = "none";
  if (average !== null) {
    variable = average;
    variableSource = "average";
  } else if (budget) {
    variable = budget;
    variableSource = "budget";
  }
  let variableShare = variable;
  if (month === today.slice(0, 7)) {
    const spent = sumMoney(
      pastInMonth(data, month, today)
        .filter((t) => t.kind === "expense" && !t.itemId)
        .map((t) => t.amount),
    );
    variableShare = Math.max(0, variable - spent);
  }

  const base = {
    month,
    variable,
    variableShare,
    variableSource,
    averageMonths: variableSource === "average" ? AVERAGE_MONTHS : 0,
    prepaid: prepaidInMonth(data, month),
  };

  const days = forecast.days.filter((d) => d.date.startsWith(month));
  const lastDay = forecast.days.at(-1)?.date;
  if (days.length === 0 || lastDay === undefined || lastDay < monthRange(month).last) {
    const planned = plannedTotals(data, month);
    return {
      ...base,
      opening: null,
      income: planned.income,
      fixedExpense: planned.expense,
      closing: null,
    };
  }
  const opening = days[0]!.opening;
  const income = sumMoney(days.map((d) => d.income));
  const fixedExpense = 0 - sumMoney(days.map((d) => d.expense));
  return {
    ...base,
    opening,
    income,
    fixedExpense,
    closing: opening + income - fixedExpense - variableShare,
  };
}

// ---------- Categories ----------

export interface CategoryShare {
  category: string;
  /** Positive amount in minor currency units. */
  paid: Kurus;
  /** Positive amount in minor currency units. */
  planned: Kurus;
}

/**
 * Groups paid and planned expenses by case-insensitive category. Due card occurrences
 * count as paid. Planned totals include overdue forecast events and exclude the variable
 * allowance. Categories beyond maxRows are combined in Other.
 */
export function categoryBreakdown(
  data: ScryeData,
  forecast: Forecast,
  month: string,
  today: IsoDate,
  maxRows = 6,
  lang: Lang = getLang(),
): CategoryShare[] {
  const OTHER = t(lang).categories.other;
  const itemCategory = new Map(data.items.map((i) => [i.id, i.category]));
  const rows = new Map<string, CategoryShare>();
  const row = (name: string | undefined): CategoryShare => {
    const category = name?.trim() || OTHER;
    const key = category.toLocaleLowerCase("tr");
    let found = rows.get(key);
    if (!found) {
      found = { category, paid: 0, planned: 0 };
      rows.set(key, found);
    }
    return found;
  };

  // Use transaction dates and allocate installments by month. Card statements are excluded
  // and card items count on their scheduled dates.
  for (const t of data.transactions) {
    if (t.kind !== "expense") continue;
    const category = t.category ?? (t.itemId ? itemCategory.get(t.itemId) : undefined);
    const shares =
      t.installments && t.installments > 1
        ? splitInstallments(t.amount, t.installments)
        : [t.amount];
    shares.forEach((amount, i) => {
      const date = i === 0 ? t.date : addMonths(t.date, i);
      if (!date.startsWith(month)) return;
      if (date <= today) row(category).paid += amount;
      else row(category).planned += amount;
    });
  }
  for (const o of cardItemOccurrences(data, month, today)) {
    if (o.due) row(o.category).paid += o.amount;
    else row(o.category).planned += o.amount;
  }
  for (const day of forecast.days) {
    if (!day.date.startsWith(month)) continue;
    for (const event of day.events) {
      if (event.kind !== "expense" || event.card || event.itemId.startsWith("islem:")) continue;
      row(itemCategory.get(event.itemId)).planned += Math.abs(event.amount);
    }
  }

  const sorted = [...rows.values()]
    .filter((r) => r.paid + r.planned > 0)
    .sort((a, b) => b.paid + b.planned - (a.paid + a.planned));
  if (sorted.length <= maxRows) return sorted;

  // Merge the rollup with any existing category matching the localized Other label.
  const otherKeys = new Set(
    [OTHER, t("tr").categories.other, t("en").categories.other].map((o) =>
      o.toLocaleLowerCase("tr"),
    ),
  );
  const existing = sorted.find((r) => otherKeys.has(r.category.toLocaleLowerCase("tr")));
  const named = sorted.filter((r) => r !== existing);
  const keep = named.slice(0, Math.max(0, maxRows - 1));
  const folded = [...named.slice(keep.length), ...(existing ? [existing] : [])];
  return [
    ...keep,
    {
      category: existing?.category ?? OTHER,
      paid: sumMoney(folded.map((r) => r.paid)),
      planned: sumMoney(folded.map((r) => r.planned)),
    },
  ];
}

// ---------- Forecast horizon ----------

export interface HorizonSummary {
  /** Number of days in the window. */
  days: number;
  firstNegative: IsoDate | null;
  /** First day after firstNegative with a nonnegative closing balance. */
  recovery: IsoDate | null;
  /** Number of separate periods with a negative balance in the window. */
  negativeSpells: number;
  worst: { date: IsoDate; balance: Kurus };
}

/** Summarizes closing balances for the first days of the forecast. */
export function horizonSummary(forecast: Forecast, days: number): HorizonSummary {
  const window = forecast.days.slice(0, Math.max(0, days));
  let firstNegative: IsoDate | null = null;
  let recovery: IsoDate | null = null;
  let negativeSpells = 0;
  let negative = false;
  let worst = window[0]
    ? { date: window[0].date, balance: window[0].closing }
    : { date: forecast.today, balance: forecast.days[0]?.opening ?? 0 };
  for (const day of window) {
    if (day.closing < worst.balance) worst = { date: day.date, balance: day.closing };
    if (day.closing < 0) {
      if (!negative) negativeSpells++;
      negative = true;
      firstNegative ??= day.date;
    } else {
      if (negative && recovery === null) recovery = day.date;
      negative = false;
    }
  }
  return { days: window.length, firstNegative, recovery, negativeSpells, worst };
}

// ---------- Date labels ----------

/** Formats a date in context, such as "on 28 December", with Turkish locative suffixes. */
export function dateLocative(date: IsoDate, lang: Lang = getLang()): string {
  const { month, day } = parseIsoDate(date);
  return t(lang).date.on(day, month);
}

/** Formats a YYYY-MM month in context, such as "in January". */
export function monthLocative(ym: string, lang: Lang = getLang()): string {
  return t(lang).date.inMonth(Number(ym.slice(5, 7)));
}

// ---------- Month wording ----------

/** Selects actual or planned wording based on the month relative to today. */
export type MonthTense = "past" | "current" | "future";

export function monthTense(month: string, today: IsoDate): MonthTense {
  const current = today.slice(0, 7);
  return month < current ? "past" : month > current ? "future" : "current";
}

/** Capitalizes the month phrase for sentence starts, such as "This month" or "In January". */
export function monthPhrase(month: string, today: IsoDate, lang: Lang = getLang()): string {
  const d = t(lang).date;
  return monthTense(month, today) === "current"
    ? d.thisMonth
    : d.inMonthStart(Number(month.slice(5, 7)));
}

/** Returns income and expense notes for the selected month's time frame. */
export function planActualNotes(
  pa: MonthPlanActual,
  tense: MonthTense,
  lang: Lang = getLang(),
): { income: string; expense: string } {
  const n = t(lang).dash.notes;
  const short = (k: Kurus) => moneyShort(k, lang);
  const past = tense === "past";
  const { planned, actual } = pa.income;
  let income: string;
  if (planned === 0 && actual === 0) income = n.noIncome;
  else if (tense === "future") income = n.planned;
  else if (actual >= planned) income = n.allIn;
  else if (actual === 0) income = past ? n.notIn : n.notYetIn;
  else income = n.partIn(short(actual), short(planned - actual), past);

  const { planned: due, paid } = pa.expense;
  const left = Math.max(0, due - paid);
  let expense: string;
  if (due === 0) expense = n.noExpense;
  else if (tense === "future") expense = n.planned;
  else if (left === 0) expense = n.allPaid;
  else expense = n.partPaid(short(paid), short(left), past);
  return { income, expense };
}
