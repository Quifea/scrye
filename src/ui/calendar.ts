/**
 * Date picker calculations for Monday-first grids, keyboard navigation, and range bounds. Dates use
 * YYYY-MM-DD strings and helpers in `core/date`.
 */
import {
  addDays,
  addMonths,
  formatIsoDate,
  isValidIsoDate,
  maxDate,
  minDate,
  weekday,
  type IsoDate,
} from "@/core";

/** Always show six weeks to keep the popover height stable. */
export const GRID_WEEKS = 6;

/**
 * Build six Monday-first weeks, filling cells before and after the month with adjacent dates.
 */
export function monthGrid(year: number, month: number): IsoDate[][] {
  const first = formatIsoDate({ year, month, day: 1 });
  const start = addDays(first, 1 - weekday(first));
  return Array.from({ length: GRID_WEEKS }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)),
  );
}

/** Clamp the date to the inclusive range. An omitted bound leaves that side open. */
export function clampDate(date: IsoDate, min?: IsoDate, max?: IsoDate): IsoDate {
  let d = date;
  if (min) d = maxDate(d, min);
  if (max) d = minDate(d, max);
  return d;
}

export function inRange(date: IsoDate, min?: IsoDate, max?: IsoDate): boolean {
  return (!min || date >= min) && (!max || date <= max);
}

/** "YYYY-MM" */
export function yearMonthOf(date: IsoDate): string {
  return date.slice(0, 7);
}

/** Focus the valid value or today's date on open, clamped to the bounds. */
export function initialFocus(
  value: IsoDate | undefined,
  today: IsoDate,
  min?: IsoDate,
  max?: IsoDate,
): IsoDate {
  return clampDate(value && isValidIsoDate(value) ? value : today, min, max);
}

/**
 * Follow the WAI-ARIA date picker pattern. Arrow keys move by day or week, Home and End by week
 * boundary, and Page Up and Page Down by month or, with Shift, year. Clamp the result to the bounds
 * and return null for other keys.
 */
export function moveFocus(
  date: IsoDate,
  key: string,
  shift: boolean,
  min?: IsoDate,
  max?: IsoDate,
): IsoDate | null {
  const next = (() => {
    switch (key) {
      case "ArrowLeft":
        return addDays(date, -1);
      case "ArrowRight":
        return addDays(date, 1);
      case "ArrowUp":
        return addDays(date, -7);
      case "ArrowDown":
        return addDays(date, 7);
      case "Home":
        return addDays(date, 1 - weekday(date));
      case "End":
        return addDays(date, 7 - weekday(date));
      case "PageUp":
        return addMonths(date, shift ? -12 : -1);
      case "PageDown":
        return addMonths(date, shift ? 12 : 1);
      default:
        return null;
    }
  })();
  return next === null ? null : clampDate(next, min, max);
}

/**
 * Move the focused day into the adjacent month, clamping to its last day and the selectable bounds.
 */
export function shiftFocusMonth(
  date: IsoDate,
  months: number,
  min?: IsoDate,
  max?: IsoDate,
): IsoDate {
  return clampDate(addMonths(date, months), min, max);
}

/** Enable an arrow if at least one selectable day exists in its direction. */
export function canShiftMonth(
  date: IsoDate,
  months: -1 | 1,
  min?: IsoDate,
  max?: IsoDate,
): boolean {
  const ym = yearMonthOf(date);
  return months < 0 ? !min || yearMonthOf(min) < ym : !max || yearMonthOf(max) > ym;
}
