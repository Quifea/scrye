/**
 * Builds the calendar day panel from Ledger movements, forecast events, and recurring rules.
 * Payments match occurrences by itemId and planned date.
 * The net tracks cash. Card charges count when their statement is due, and recorded payments
 * count on the transaction date. Unpaid past occurrences appear as overdue and affect today's net.
 */
import { expand, type Forecast, type ForecastEvent, type IsoDate, type Kurus } from "@/core";
import type { ScryeData, Transaction } from "@/storage";
import { t as dictOf } from "@/i18n";
import { monthMovements } from "./ledger";
import { cardCycleOf, quickPayable } from "./model";

export type DayTense = "past" | "today" | "future";

export interface DayMovement {
  tx: Transaction;
  name: string;
  /**
   * Signed amount, positive for income and negative for expenses. Installments use the full cost.
   */
  amount: Kurus;
  /** Card charges affect cash through the statement and are excluded from the daily net. */
  onCard: boolean;
}

/**
 * Paid occurrences have a recorded payment. Pending ones are due today or later.
 * Overdue ones are past due and unpaid. Card items settle through their statement.
 */
export type PlannedState = "paid" | "pending" | "overdue" | "card";

export interface DayPlanned {
  key: string;
  name: string;
  /** Signed amount, positive for income and negative for expenses. */
  amount: Kurus;
  state: PlannedState;
  /** Whether the amount affects the daily net. */
  counted: boolean;
  /** Nominal occurrence date, or closing date for a statement. */
  nominal: IsoDate;
  /** Forecast event used to mark an occurrence paid when eligible. */
  event?: ForecastEvent;
  /** Payment transaction date for paid occurrences. */
  paidOn?: IsoDate;
  /** Card account name for card occurrences. */
  cardName?: string;
  /** Statement closing date and number of entries. */
  statement?: { closing: IsoDate; lines: number };
}

export interface DayDetail {
  date: IsoDate;
  tense: DayTense;
  movements: DayMovement[];
  planned: DayPlanned[];
  /** Variable spending allowance, nonpositive and zero outside the forecast. */
  variable: Kurus;
  /** Net cash flow from non-card movements, counted planned items, and variable spending. */
  net: Kurus;
  /** Forecast closing balance, or null outside the forecast. */
  closing: Kurus | null;
}

/** Display name shared with the calendar cell. Falls back from item name to note or category. */
export function txLabel(t: Transaction, data: ScryeData): string {
  const c = dictOf().common;
  if (t.itemId) return data.items.find((i) => i.id === t.itemId)?.name ?? t.category ?? c.payment;
  return t.note || t.category || (t.kind === "income" ? c.income : c.spending);
}

function signed(kind: "income" | "expense", amount: Kurus): Kurus {
  return kind === "income" ? amount : -amount;
}

export function dayDetail(
  data: ScryeData,
  forecast: Forecast,
  date: IsoDate,
  today: IsoDate,
): DayDetail {
  const tense: DayTense = date < today ? "past" : date === today ? "today" : "future";
  const cards = new Map(data.accounts.filter((a) => cardCycleOf(a)).map((a) => [a.id, a.name]));
  const day = date >= today ? forecast.days.find((d) => d.date === date) : undefined;

  const movements: DayMovement[] = (
    monthMovements(data, date.slice(0, 7)).days.find((d) => d.date === date)?.txs ?? []
  ).map((tx) => ({
    tx,
    name: txLabel(tx, data),
    amount: signed(tx.kind, tx.amount),
    onCard: tx.accountId !== undefined && cards.has(tx.accountId),
  }));

  const payments = new Map<string, Transaction>();
  for (const t of data.transactions) {
    if (t.itemId && t.planned) payments.set(`${t.itemId}|${t.planned}`, t);
  }

  const planned: DayPlanned[] = [];
  // Include pending items, overdue items assigned to today, and statements from the forecast.
  // Future recorded transactions ("islem:") are already in movements.
  for (const e of day?.events ?? []) {
    if (e.itemId.startsWith("islem:")) continue;
    planned.push({
      key: `${e.itemId}|${e.nominal}`,
      name: e.name,
      amount: e.amount,
      state: e.overdue ? "overdue" : "pending",
      counted: true,
      nominal: e.nominal,
      event: e,
      statement: e.card ? { closing: e.card.closing, lines: e.card.lines.length } : undefined,
    });
  }

  for (const item of data.items) {
    let occurrences;
    try {
      occurrences = expand(item.rule, date, date);
    } catch {
      continue; // The forecast also skips invalid rules.
    }
    for (const o of occurrences) {
      const key = `${item.id}|${o.nominal}`;
      const amount = signed(item.kind, o.amount ?? item.amount);
      const base = { key, name: item.name, amount, nominal: o.nominal };
      const payment = payments.get(key);
      const cardName = item.accountId !== undefined ? cards.get(item.accountId) : undefined;
      if (payment) {
        planned.push({ ...base, state: "paid", counted: false, paidOn: payment.date });
      } else if (cardName !== undefined) {
        planned.push({ ...base, state: "card", counted: false, cardName });
      } else if (date < today) {
        // Link the overdue forecast event on its original day so it can be marked paid there.
        const event = forecast.overdue.find((e) => e.itemId === item.id && e.nominal === o.nominal);
        planned.push({ ...base, state: "overdue", counted: false, event });
      } else if (!day) {
        // Use the recurrence rule beyond the forecast window.
        planned.push({ ...base, state: "pending", counted: true });
      }
      // Pending occurrences inside the window already came from the forecast.
    }
  }

  const variable = day?.variable ?? 0;
  let net = variable;
  for (const m of movements) if (!m.onCard) net += m.amount;
  for (const p of planned) if (p.counted) net += p.amount;

  return { date, tense, movements, planned, variable, net, closing: day?.closing ?? null };
}

/**
 * Due occurrences can be marked paid in one click. Future occurrences open the early payment
 * dialog. Paid items, card items, statements, and rows without a forecast event have no action.
 */
export function plannedAction(p: DayPlanned, today: IsoDate): "pay" | "early" | null {
  const e = p.event;
  if (!e || e.card || e.itemId.startsWith("islem:")) return null;
  if (p.state !== "pending" && p.state !== "overdue") return null;
  return quickPayable(e, today) ? "pay" : "early";
}
