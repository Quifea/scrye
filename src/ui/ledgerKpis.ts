/**
 * Builds Ledger cards from monthly totals, account balances, and the forecast.
 * The current month shows actuals, pending amounts, today's balance, and forecast close.
 * Past months show actuals, unpaid amounts, and recorded opening and closing balances.
 * Future months show planned totals and forecast opening and closing balances when available.
 * The spending ratio rounds expenses divided by income to a whole percent.
 */
import { addDays, diffDays, endOfMonth, type Forecast, type IsoDate, type Kurus } from "@/core";
import type { ScryeData } from "@/storage";
import { monthTense, type MonthTense } from "./dashboard";
import type { MonthLedger } from "./ledger";
import { currentBalance, openedBy } from "./model";

export interface MonthKpis {
  tense: MonthTense;
  /** Positive amount in minor currency units. */
  income: Kurus;
  /** Pending income this month, unpaid income in past months, or zero for future months. */
  incomeRest: Kurus;
  expense: Kurus;
  expenseRest: Kurus;
  /** Signed income minus expenses. */
  net: Kurus;
  /** Whole percentage of expenses divided by income, or null for zero income. */
  ratio: number | null;
}

/**
 * Rounds half up to a whole percentage with integer arithmetic. A nonpositive divisor yields null.
 */
export function percentOf(part: Kurus, whole: Kurus): number | null {
  if (whole <= 0) return null;
  return Math.floor((part * 200 + whole) / (whole * 2));
}

export function monthKpis(ledger: MonthLedger, month: string, today: IsoDate): MonthKpis {
  const tense = monthTense(month, today);
  const { income, expense } = ledger.totals;
  const future = tense === "future";
  const inc = future ? income.expected : income.actual;
  const exp = future ? expense.expected : expense.actual;
  return {
    tense,
    income: inc,
    incomeRest: future ? 0 : income.pending,
    expense: exp,
    expenseRest: future ? 0 : expense.pending,
    net: inc - exp,
    ratio: percentOf(exp, inc),
  };
}

export interface BalanceKpi {
  tense: MonthTense;
  /** Today's balance this month, or the recorded or forecast close for other months. */
  main: Kurus | null;
  /** Forecast close this month, or the opening balance for other months. */
  sub: Kurus | null;
  /** Days left this month excluding today, or zero for other months. */
  daysLeft: number;
}

/**
 * A balance is known once an account with an opening balance has opened. If no accounts
 * define opening balances, the first transaction establishes a known balance.
 */
export function balanceKnown(data: ScryeData, date: IsoDate): boolean {
  const opened = data.accounts.filter((a) => a.openingBalance !== undefined);
  if (opened.length > 0) return opened.some((a) => openedBy(a, date));
  return data.transactions.some((t) => t.date <= date);
}

/** Forecast length needed to cover the last day of the month, subject to min. */
export function forecastDaysFor(month: string, today: IsoDate, min = 120): number {
  const last = endOfMonth(`${month}-01`);
  return Math.max(min, last > today ? diffDays(today, last) + 1 : 0);
}

/** Forecast closing balance, or null if the last day of the month is outside the window. */
function closingOf(forecast: Forecast | null, month: string): Kurus | null {
  const last = endOfMonth(`${month}-01`);
  const day = forecast?.days.find((d) => d.date === last);
  return day ? day.closing : null;
}

export function balanceKpi(
  data: ScryeData,
  forecast: Forecast | null,
  month: string,
  today: IsoDate,
): BalanceKpi {
  const tense = monthTense(month, today);
  const first = `${month}-01`;
  if (tense === "past") {
    const on = (date: IsoDate) => (balanceKnown(data, date) ? currentBalance(data, date) : null);
    return { tense, main: on(endOfMonth(first)), sub: on(addDays(first, -1)), daysLeft: 0 };
  }
  if (tense === "current") {
    return {
      tense,
      main: currentBalance(data, today),
      sub: closingOf(forecast, month),
      daysLeft: diffDays(today, endOfMonth(first)),
    };
  }
  const opening = forecast?.days.find((d) => d.date === first)?.opening ?? null;
  return { tense, main: closingOf(forecast, month), sub: opening, daysLeft: 0 };
}
