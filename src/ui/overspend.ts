/**
 * Reports monthly category overages for actual variable expenses. A positive category
 * budget takes precedence over the historical average. The average uses only prior months
 * with spending and requires minMonths such months. Only the average uses a tolerance,
 * and both thresholds enforce minOver. Matching uses Turkish case folding and keeps the
 * first spelling seen in transactions.
 */
import { addMonthsToYearMonth, daysInMonth, parseIsoDate, type IsoDate, type Kurus } from "@/core";
import type { Transaction } from "@/storage";

export interface Overspend {
  category: string;
  /** Monthly spending in positive minor currency units. */
  spent: Kurus;
  /** What it is compared against. */
  baseline: Kurus;
  basis: "budget" | "average";
  /** spent - baseline (> 0). */
  over: Kurus;
  /** spent / baseline, e.g. 1.4 */
  ratio: number;
}

export interface OverspendOptions {
  /** Monthly category limits in minor currency units. These override historical averages. */
  budgets?: Record<string, Kurus>;
  /** How many full previous months make the average. Default 3. */
  months?: number;
  /** Minimum previous months WITH spending in that category to use an average. Default 2. */
  minMonths?: number;
  /** Average-based: flag only if spent > average * (1 + this). Default 0.2. Not used for budgets (budget: flag if spent > budget). */
  tolerance?: number;
  /** Minimum overage in minor currency units. Defaults to 10,000 for either baseline. */
  minOver?: Kurus;
}

const DEFAULT_MONTHS = 3;
const DEFAULT_MIN_MONTHS = 2;
const DEFAULT_TOLERANCE = 0.2;
const DEFAULT_MIN_OVER = 10_000;

/** Prevents floating-point rounding from flagging spending exactly at the tolerance. */
const EPSILON = 1e-9;

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

function parseMonth(text: string): { year: number; month: number } {
  const match = MONTH_PATTERN.exec(text);
  if (!match) {
    throw new RangeError(`Geçersiz ay: "${text}" (beklenen biçim: 2026-12)`);
  }
  const year = Number(match[1]);
  if (year < 1) {
    throw new RangeError(`Geçersiz ay: "${text}" (yıl 1..9999 olmalı)`);
  }
  return { year, month: Number(match[2]) };
}

function formatMonth(year: number, month: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

/** Normalizes budget and transaction category names with Turkish case folding. */
function categoryKey(category: string): string {
  return category.toLocaleLowerCase("tr");
}

/** Converts a numeric option to an integer or uses the default when invalid or absent. */
function countOption(value: number | undefined, fallback: number, minimum: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(minimum, Math.floor(value));
}

/** Rounds spent divided by baseline to two decimals, multiplying first to limit rounding error. */
function ratioOf(spent: Kurus, baseline: Kurus): number {
  return Math.round((spent * 100) / baseline) / 100;
}

/** Averages prior months or returns null without enough months with spending. */
function averageBaseline(
  byMonth: ReadonlyMap<string, Kurus> | undefined,
  previousMonths: readonly string[],
  minMonths: number,
): Kurus | null {
  if (!byMonth) return null;
  let total = 0;
  let monthsWithSpending = 0;
  for (const month of previousMonths) {
    const spent = byMonth.get(month) ?? 0;
    if (spent <= 0) continue;
    total += spent;
    monthsWithSpending++;
  }
  if (monthsWithSpending < minMonths) return null;
  return Math.round(total / monthsWithSpending);
}

/**
 * month = "YYYY-MM". Returns overspent categories sorted by `over` descending
 * (tie: category name, Turkish locale).
 */
export function overspending(
  transactions: readonly Transaction[],
  month: string,
  options?: OverspendOptions,
): Overspend[] {
  const { year, month: monthNumber } = parseMonth(month);

  const months = countOption(options?.months, DEFAULT_MONTHS, 0);
  const minMonths = countOption(options?.minMonths, DEFAULT_MIN_MONTHS, 1);
  const minOver = countOption(options?.minOver, DEFAULT_MIN_OVER, 0);
  const tolerance = options?.tolerance ?? DEFAULT_TOLERANCE;

  const budgetByKey = new Map<string, Kurus>();
  for (const [name, limit] of Object.entries(options?.budgets ?? {})) {
    if (!Number.isFinite(limit) || limit <= 0) continue;
    budgetByKey.set(categoryKey(name), limit);
  }

  const previousMonths: string[] = [];
  for (let i = 1; i <= months; i++) {
    const prev = addMonthsToYearMonth(year, monthNumber, -i);
    previousMonths.push(formatMonth(prev.year, prev.month));
  }
  const previousSet = new Set(previousMonths);

  // Track totals by category for the target month and by category and month for prior months.
  const monthSpend = new Map<string, { category: string; spent: Kurus }>();
  const previousSpend = new Map<string, Map<string, Kurus>>();

  for (const t of transactions) {
    if (t.kind !== "expense" || t.itemId || t.installments) continue;
    const category = t.category;
    if (!category || category.trim() === "") continue;

    const key = categoryKey(category);
    const dateMonth = t.date.slice(0, 7);

    if (dateMonth === month) {
      const entry = monthSpend.get(key);
      if (entry) entry.spent += t.amount;
      else monthSpend.set(key, { category, spent: t.amount });
    } else if (previousSet.has(dateMonth)) {
      let byMonth = previousSpend.get(key);
      if (!byMonth) previousSpend.set(key, (byMonth = new Map()));
      byMonth.set(dateMonth, (byMonth.get(dateMonth) ?? 0) + t.amount);
    }
  }

  const result: Overspend[] = [];
  for (const [key, { category, spent }] of monthSpend) {
    const budget = budgetByKey.get(key);
    if (budget !== undefined) {
      const over = spent - budget;
      if (spent <= budget || over < minOver) continue;
      result.push({
        category,
        spent,
        baseline: budget,
        basis: "budget",
        over,
        ratio: ratioOf(spent, budget),
      });
      continue;
    }

    const baseline = averageBaseline(previousSpend.get(key), previousMonths, minMonths);
    if (baseline === null) continue;
    if (!(spent > baseline * (1 + tolerance) + EPSILON)) continue;
    const over = spent - baseline;
    if (over <= 0 || over < minOver) continue;
    result.push({
      category,
      spent,
      baseline,
      basis: "average",
      over,
      ratio: ratioOf(spent, baseline),
    });
  }

  result.sort((a, b) => b.over - a.over || a.category.localeCompare(b.category, "tr"));
  return result;
}

/**
 * Whether the month-end warning should be shown for `month` on `today`:
 * true in the last 3 days of that month, and during the first 7 days of the following month. Otherwise false.
 */
export function overspendDue(month: string, today: IsoDate): boolean {
  const { year, month: monthNumber } = parseMonth(month);
  const day = parseIsoDate(today);

  if (day.year === year && day.month === monthNumber) {
    return day.day > daysInMonth(year, monthNumber) - 3;
  }

  const next = addMonthsToYearMonth(year, monthNumber, 1);
  return day.year === next.year && day.month === next.month && day.day <= 7;
}
