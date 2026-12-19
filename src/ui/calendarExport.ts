/**
 * Turn forecast payments and income into calendar events. Omit the spending allowance and overdue
 * items because they lack future dates. `buildIcs` in `io/ics.ts` handles serialization.
 */
import type { Forecast } from "@/core";
import type { IcsEvent } from "@/io";
import { formatAmount } from "./currency";

/**
 * Use item and nominal date in each event ID so reimporting updates the same event. Export actual
 * amounts regardless of the amount visibility setting.
 */
export function calendarEvents(forecast: Forecast, currency?: string): IcsEvent[] {
  const out: IcsEvent[] = [];
  for (const day of forecast.days) {
    for (const e of day.events) {
      if (e.overdue) continue;
      const amount = formatAmount(Math.abs(e.amount), currency);
      out.push({
        id: `${e.itemId}-${e.nominal}`.replace(/[^A-Za-z0-9_.:-]/g, "_"),
        date: e.date,
        summary: `${e.name} · ${e.amount > 0 ? "+" : ""}${amount}`,
        description: e.card ? e.card.lines.map((l) => l.name).join(", ") : undefined,
      });
    }
  }
  return out;
}
