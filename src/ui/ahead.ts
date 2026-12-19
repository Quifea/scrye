/**
 * Summarize this month and the next 11 months using `buildForecast` and `currentBalance`. Expenses
 * include planned outflows, card statements due, and the spending allowance, so each closing
 * balance rolls into the next opening balance. The current month combines actuals with the
 * forecast. Derive actual expenses from the balance change, or sum transactions if the opening
 * balance is unknown. Track the lowest daily balance to catch shortfalls within a month.
 */
import { addDays, diffDays, sumMoney, type Forecast, type IsoDate, type Kurus } from "@/core";
import type { ScryeData } from "@/storage";
import { balanceKnown, forecastDaysFor } from "./ledgerKpis";
import { currentBalance } from "./model";
import { periodAt, shiftPeriod, type Period } from "./periods";

export const AHEAD_MONTHS = 12;

export interface AheadMonth {
  /** Starting month in YYYY-MM format. Clicking the row opens that ledger month. */
  month: string;
  /** Inclusive period boundaries. A start day of 1 gives calendar months. */
  start: IsoDate;
  end: IsoDate;
  current: boolean;
  /** Previous month's closing balance, or null if the opening balance is unknown. */
  opening: Kurus | null;
  /** Positive amount in minor currency units. */
  income: Kurus;
  /**
   * Cash outflow in positive minor units, including planned expenses, card statements, and the
   * spending allowance.
   */
  expense: Kurus;
  /** income − expense. */
  net: Kurus;
  closing: Kurus;
  /** Lowest daily closing balance, starting today for the current month. */
  low: { date: IsoDate; balance: Kurus };
}

export interface AheadSummary {
  months: AheadMonth[];
  /** First month with a negative closing balance, or null. */
  firstNegativeMonth: string | null;
  /** First day with a negative closing balance, or null. */
  firstNegativeDay: IsoDate | null;
  /** Totals across all 12 periods. */
  totals: { income: Kurus; expense: Kurus; net: Kurus };
}

/**
 * A period runs from `startDay` through the day before the next period starts. Clamp missing start
 * days to the month's last day. The first period contains today.
 */
export function aheadPeriods(today: IsoDate, startDay = 1): Period[] {
  const spec = { kind: "monthly", day: startDay } as const;
  const first = periodAt(spec, today);
  // Use the same boundaries as monthly period calendars in `periods.ts`.
  return Array.from({ length: AHEAD_MONTHS }, (_, i) => shiftPeriod(spec, first, i));
}

/** Days from today through the end of the twelfth period. */
export function aheadHorizonDays(today: IsoDate, startDay = 1): number {
  const last = aheadPeriods(today, startDay).at(-1)!.end;
  return Math.max(forecastDaysFor(today.slice(0, 7), today), diffDays(today, last) + 1);
}

/**
 * Include only fully covered periods. Use `aheadHorizonDays` to build a forecast that covers all
 * 12.
 */
export function aheadMonths(
  data: ScryeData,
  forecast: Forecast,
  today: IsoDate,
  startDay = 1,
): AheadSummary {
  const months: AheadMonth[] = [];
  const periods = aheadPeriods(today, startDay);
  for (let i = 0; i < periods.length; i++) {
    const { start, end } = periods[i]!;
    const month = start.slice(0, 7);
    const days = forecast.days.filter((d) => d.date >= start && d.date <= end);
    const last = days.at(-1);
    if (!last || last.date !== end) break;

    const fIncome = sumMoney(days.map((d) => d.income));
    const fExpense = 0 - sumMoney(days.map((d) => d.expense + d.variable));
    let low = { date: days[0]!.date, balance: days[0]!.closing };
    for (const d of days) if (d.closing < low.balance) low = { date: d.date, balance: d.closing };

    let opening: Kurus | null;
    let income = fIncome;
    let expense = fExpense;
    if (i === 0) {
      const prevEnd = addDays(start, -1);
      opening = balanceKnown(data, prevEnd) ? currentBalance(data, prevEnd) : null;
      const done = data.transactions.filter((t) => t.date >= start && t.date <= today);
      const doneIncome = sumMoney(done.filter((t) => t.kind === "income").map((t) => t.amount));
      const doneExpense =
        opening === null
          ? sumMoney(done.filter((t) => t.kind === "expense").map((t) => t.amount))
          : opening + doneIncome - currentBalance(data, today);
      income += doneIncome;
      expense += doneExpense;
    } else {
      opening = days[0]!.opening;
    }
    months.push({
      month,
      start,
      end,
      current: i === 0,
      opening,
      income,
      expense,
      net: income - expense,
      closing: last.closing,
      low,
    });
  }

  const firstNegativeMonth = months.find((m) => m.closing < 0)?.month ?? null;
  const firstNegativeDay = months.some((m) => m.low.balance < 0) ? forecast.firstNegativeDay : null;
  const income = sumMoney(months.map((m) => m.income));
  const expense = sumMoney(months.map((m) => m.expense));
  return {
    months,
    firstNegativeMonth,
    firstNegativeDay,
    totals: { income, expense, net: income - expense },
  };
}
