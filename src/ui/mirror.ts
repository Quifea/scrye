/**
 * Summarizes the forecast for the sidebar strip, including closing balances, the lowest
 * day, and the first day with a negative balance.
 */
import type { Forecast } from "@/core";
import type { IsoDate, Kurus } from "@/core";

export interface Mirror {
  /** Closing balances for up to days days, including today. */
  points: Kurus[];
  /** Lowest closing balance and its first date in the window. */
  low: { date: IsoDate; balance: Kurus; index: number };
  /** First negative day in the window, or null if none. */
  firstNegative: { date: IsoDate; index: number } | null;
  /** Final day of the window. */
  end: IsoDate;
}

/** Builds the sidebar summary, or returns null without forecast days. */
export function mirrorOf(forecast: Forecast, days = 30): Mirror | null {
  const window = forecast.days.slice(0, Math.max(1, days));
  if (window.length === 0) return null;
  const points = window.map((d) => d.closing);
  let lowIndex = 0;
  points.forEach((p, i) => {
    if (p < points[lowIndex]!) lowIndex = i;
  });
  const negIndex = points.findIndex((p) => p < 0);
  return {
    points,
    low: { date: window[lowIndex]!.date, balance: points[lowIndex]!, index: lowIndex },
    firstNegative: negIndex < 0 ? null : { date: window[negIndex]!.date, index: negIndex },
    end: window[window.length - 1]!.date,
  };
}

/**
 * Fits the closing balance step path to the SVG viewport. Returns the zero line's y
 * coordinate when it falls inside the viewport.
 */
export function mirrorPath(
  points: readonly Kurus[],
  width: number,
  height: number,
  pad = 2,
): { line: string; zeroY: number | null; x: (i: number) => number; y: (v: Kurus) => number } {
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const step = points.length > 1 ? width / (points.length - 1) : 0;
  const x = (i: number) => Math.round(i * step * 100) / 100;
  const y = (v: Kurus) =>
    max === min
      ? Math.round(height / 2)
      : Math.round((pad + ((max - v) / span) * (height - 2 * pad)) * 100) / 100;
  let line = "";
  points.forEach((p, i) => {
    if (i === 0) line = `M${x(0)} ${y(p)}`;
    else line += ` H${x(i)} V${y(p)}`;
  });
  const zeroY = min <= 0 && max >= 0 && max !== min ? y(0) : null;
  return { line, zeroY, x, y };
}
