/**
 * Builds category slices and donut geometry from monthly Ledger totals. Closed months show
 * actuals and report unpaid amounts separately. The current month splits slices into actual
 * and pending amounts. Future months show planned totals.
 * Zero-value categories are omitted. Small or excess categories are rolled into Other,
 * except a single small category can retain its label. Whole percentages sum to 100 using
 * largest remainders. Category colors follow user choices and category order.
 */
import { sumMoney, type IsoDate, type Kurus } from "@/core";
import type { ScryeData } from "@/storage";
import { t as dictOf } from "@/i18n";
import { chosenColors } from "./iconStyle";
import { monthTense, type MonthTense } from "./dashboard";
import { monthLedger, type Cell, type LedgerRow, type MonthLedger } from "./ledger";
import { categoriesOf } from "./model";

/** Maximum slices per ring, including Other. */
export const MAX_SLICES = 6;
/** Number of chart colors defined in index.css. */
export const CHART_COLORS = 8;
/** Categories below this share in basis points are grouped into Other. */
export const MIN_SHARE_BP = 300;
/** Reserved key for the Other rollup. */
export const OTHER_KEY = "\u0000diger";

export type SummaryBasis = "actual" | "expected";

export interface SummarySlice {
  /** Stable lowercased category key, or OTHER_KEY for the rollup. */
  key: string;
  /**
   * Category name or UNCATEGORIZED. The rollup uses an existing Other category name or an
   * empty string for the localized default label.
   */
  category: string;
  /** Whether the slice groups multiple categories. */
  other: boolean;
  /** Categories in the rollup, ordered largest first. */
  members: string[];
  /** Actual portion of the slice. */
  actual: Kurus;
  /** Pending portion of the slice, zero for closed months. */
  pending: Kurus;
  /** Actual plus pending value. */
  value: Kurus;
  /** Whole percentage. All slices together total 100. */
  percent: number;
  /** Chart color index assigned by category. The rollup uses neutral (-1). */
  color: number;
}

export interface SummarySide {
  /** Slices ordered largest first, with the rollup last. */
  slices: SummarySlice[];
  /** Total amount across slices. */
  total: Kurus;
  /** Actual and pending amounts that make up the total. */
  actual: Kurus;
  pending: Kurus;
}

export interface MonthSummary {
  /** "2026-12" */
  month: string;
  tense: MonthTense;
  /** Actual for closed months and expected for current and future months. */
  basis: SummaryBasis;
  income: SummarySide;
  expense: SummarySide;
  /** Signed income total minus expense total. */
  net: Kurus;
  /** Positive unpaid amounts excluded from closed-month totals. Zero for other months. */
  unpaid: { income: Kurus; expense: Kurus };
  /** Original Ledger totals. */
  ledgerTotals: MonthLedger["totals"];
}

const lower = (s: string) => s.toLocaleLowerCase("tr");

/** Localized category names that merge with the Other rollup. */
const OTHER_NAMES = new Set([
  lower(dictOf("tr").categories.other),
  lower(dictOf("en").categories.other),
]);

interface Part {
  category: string;
  actual: Kurus;
  pending: Kurus;
  value: Kurus;
}

/**
 * Assigns whole percentages by largest remainder, breaking ties by input order.
 * Uses integer comparisons and returns all zeros for a zero total.
 */
export function percents(values: readonly Kurus[]): number[] {
  const total = sumMoney(values);
  if (total <= 0) return values.map(() => 0);
  const base = values.map((v) => Math.floor((v * 100) / total));
  const rest = values.map((v, i) => ({ i, r: v * 100 - (base[i] ?? 0) * total }));
  let left = 100 - base.reduce((s, b) => s + b, 0);
  rest.sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of rest) {
    if (left <= 0) break;
    base[i] = (base[i] ?? 0) + 1;
    left--;
  }
  return base;
}

/** Checks whether a localized Other category should use the neutral color. */
export function isOtherCategory(name: string): boolean {
  return OTHER_NAMES.has(lower(name));
}

/**
 * Assigns stable colors by lowercased category name. Custom choices take precedence.
 * Then the first eight listed categories get available chart colors in order. Remaining
 * visible categories fill unused colors before cycling. Other always uses neutral (-1).
 */
export function categoryColors(
  order: readonly string[],
  visible: readonly string[],
  chosen: ReadonlyMap<string, number> = new Map(),
): Map<string, number> {
  const fixed = new Map<string, number>();
  order.slice(0, CHART_COLORS).forEach((c, i) => {
    if (!isOtherCategory(c) && !fixed.has(lower(c))) fixed.set(lower(c), i);
  });
  const out = new Map<string, number>();
  const used = new Set<number>();
  for (const c of visible) {
    const key = lower(c);
    const pick = chosen.get(key);
    if (out.has(key) || pick === undefined) continue;
    out.set(key, pick);
    if (pick >= 0) used.add(pick);
  }
  const rest: string[] = [];
  for (const c of visible) {
    const key = lower(c);
    if (out.has(key)) continue;
    if (isOtherCategory(c)) out.set(key, -1);
    else if (fixed.has(key) && !used.has(fixed.get(key)!)) {
      out.set(key, fixed.get(key)!);
      used.add(fixed.get(key)!);
    } else rest.push(key);
  }
  for (const key of rest) {
    if (out.has(key)) continue;
    let color = 0;
    while (color < CHART_COLORS && used.has(color)) color++;
    if (color === CHART_COLORS) {
      // Reuse colors in visible order once all are taken.
      color = used.size % CHART_COLORS;
      used.clear();
    }
    used.add(color);
    out.set(key, color);
  }
  return out;
}

function partsOf(rows: readonly LedgerRow[], basis: SummaryBasis): Part[] {
  return rows
    .map((r) => {
      const pending = basis === "actual" ? 0 : r.pending;
      return { category: r.category, actual: r.actual, pending, value: r.actual + pending };
    })
    .filter((p) => p.value > 0)
    .sort((a, b) => b.value - a.value || a.category.localeCompare(b.category, "tr"));
}

/**
 * Converts categories to slices, grouping small and excess categories in Other.
 * Colors follow category order, or slice order if no category order is supplied.
 */
export function sliceSide(
  rows: readonly LedgerRow[],
  basis: SummaryBasis,
  order: readonly string[] = [],
  chosen?: ReadonlyMap<string, number>,
): SummarySide {
  const parts = partsOf(rows, basis);
  const total = sumMoney(parts.map((p) => p.value));
  const existing = parts.find((p) => OTHER_NAMES.has(lower(p.category)));
  const named = parts.filter((p) => p !== existing);
  const small = (p: Part) => p.value * 10_000 < MIN_SHARE_BP * total;

  let keep = named.filter((p) => !small(p));
  let fold = named.filter(small);
  // Keep a lone small category under its own name.
  if (!existing && fold.length === 1) {
    keep = named;
    fold = [];
  }
  const needOther = fold.length > 0 || existing !== undefined;
  if (keep.length + (needOther ? 1 : 0) > MAX_SLICES) {
    const n = MAX_SLICES - 1;
    fold = [...keep.slice(n), ...fold];
    keep = keep.slice(0, n);
  }

  const colors = categoryColors(
    order,
    keep.map((p) => p.category),
    chosen,
  );
  const slices: Omit<SummarySlice, "percent">[] = keep.map((p) => ({
    key: lower(p.category),
    category: p.category,
    other: false,
    members: [],
    actual: p.actual,
    pending: p.pending,
    value: p.value,
    color: colors.get(lower(p.category)) ?? 0,
  }));
  if (fold.length > 0 || existing) {
    const all = existing ? [...fold, existing] : fold;
    const actual = sumMoney(all.map((p) => p.actual));
    const pending = sumMoney(all.map((p) => p.pending));
    slices.push({
      key: OTHER_KEY,
      category: existing?.category ?? "",
      other: true,
      members: fold.map((p) => p.category),
      actual,
      pending,
      value: actual + pending,
      color: -1,
    });
  }
  const pct = percents(slices.map((s) => s.value));
  return {
    slices: slices.map((s, i) => ({ ...s, percent: pct[i] ?? 0 })),
    total,
    actual: sumMoney(parts.map((p) => p.actual)),
    pending: sumMoney(parts.map((p) => p.pending)),
  };
}

/** Builds the month summary from monthly Ledger totals. */
export function summaryFromLedger(
  ledger: MonthLedger,
  month: string,
  today: IsoDate,
  order: readonly string[] = [],
  chosen?: ReadonlyMap<string, number>,
): MonthSummary {
  const tense = monthTense(month, today);
  const basis: SummaryBasis = tense === "past" ? "actual" : "expected";
  const income = sliceSide(ledger.income, basis, order, chosen);
  const expense = sliceSide(ledger.expense, basis, order, chosen);
  const { totals } = ledger;
  return {
    month,
    tense,
    basis,
    income,
    expense,
    net: income.total - expense.total,
    unpaid:
      basis === "actual"
        ? { income: totals.income.pending, expense: totals.expense.pending }
        : { income: 0, expense: 0 },
    ledgerTotals: totals,
  };
}

/**
 * Summarizes a YYYY-MM month with Ledger totals and colors from category order and user choices.
 */
export function monthSummary(data: ScryeData, ym: string, today: IsoDate): MonthSummary {
  const ledger = monthLedger(data, ym, today);
  return summaryFromLedger(ledger, ym, today, categoriesOf(data), chosenColors(data));
}

/** Returns the actual total for closed months and the expected total otherwise. */
export function basisOf(cell: Cell, basis: SummaryBasis): Kurus {
  return basis === "actual" ? cell.actual : cell.expected;
}

// ---------- Donut geometry ----------

export interface Arc {
  /** Fraction of the ring, clockwise from twelve o'clock, in [0, 1]. */
  start: number;
  end: number;
}

/**
 * Converts slices to adjacent arcs covering the full ring. Each slice places the solid
 * actual segment before the faded planned segment.
 */
export function donutArcs(
  slices: readonly Pick<SummarySlice, "key" | "actual" | "pending" | "value">[],
): { key: string; whole: Arc; solid: Arc | null; faded: Arc | null }[] {
  const total = sumMoney(slices.map((s) => s.value));
  if (total <= 0) return [];
  let at = 0;
  return slices.map((s, i) => {
    const start = at;
    const mid = start + s.actual / total;
    // End at exactly 1 to avoid a rounding gap in the ring.
    const end = i === slices.length - 1 ? 1 : start + s.value / total;
    at = end;
    return {
      key: s.key,
      whole: { start, end },
      solid: s.actual > 0 ? { start, end: s.pending > 0 ? mid : end } : null,
      faded: s.pending > 0 ? { start: s.actual > 0 ? mid : start, end } : null,
    };
  });
}

const round = (n: number) => Math.round(n * 1000) / 1000;

function point(fraction: number, radius: number): string {
  const a = fraction * 2 * Math.PI;
  return `${round(Math.sin(a) * radius)} ${round(-Math.cos(a) * radius)}`;
}

/**
 * Builds an SVG ring segment centered at (0, 0). A full ring needs two half-arcs because
 * a single arc would start and end at the same point.
 */
export function ringPath(arc: Arc, outer: number, inner: number): string {
  const span = arc.end - arc.start;
  if (span <= 0) return "";
  if (span >= 0.9999) {
    const half = arc.start + 0.5;
    return [
      `M ${point(arc.start, outer)}`,
      `A ${outer} ${outer} 0 1 1 ${point(half, outer)}`,
      `A ${outer} ${outer} 0 1 1 ${point(arc.start, outer)}`,
      `M ${point(arc.start, inner)}`,
      `A ${inner} ${inner} 0 1 0 ${point(half, inner)}`,
      `A ${inner} ${inner} 0 1 0 ${point(arc.start, inner)}`,
      "Z",
    ].join(" ");
  }
  const large = span > 0.5 ? 1 : 0;
  return [
    `M ${point(arc.start, outer)}`,
    `A ${outer} ${outer} 0 ${large} 1 ${point(arc.end, outer)}`,
    `L ${point(arc.end, inner)}`,
    `A ${inner} ${inner} 0 ${large} 0 ${point(arc.start, inner)}`,
    "Z",
  ].join(" ");
}
