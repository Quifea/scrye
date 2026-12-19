/**
 * Projects each day's closing balance from today's opening balance, scheduled items,
 * and the variable spending budget.
 *
 * Today's opening balance excludes today's scheduled items. Settled occurrences are skipped.
 * With `lookbackFrom`, unsettled occurrences through yesterday are listed as overdue.
 * Overdue expenses are booked today. Overdue income is listed without increasing the balance.
 *
 * Variable spending is spread evenly over each month. For the current month, only the unspent
 * budget is spread over the remaining days.
 *
 * Card statements are paid in full on their due date. Scheduled card charges are automatic,
 * and statements due before today are treated as paid.
 */
import {
  addDays,
  daysInMonth,
  diffDays,
  isValidIsoDate,
  minDate,
  monthKey,
  parseIsoDate,
  type IsoDate,
} from "./date";
import { assertKurus, splitInstallments, type Kurus } from "./money";
import { expand, validateRule, type RecurrenceRule } from "./recurrence";
import {
  chargeSchedule,
  statementFor,
  validateCharge,
  validateCycle,
  type CardCharge,
  type CardCycle,
} from "./card";

export type ItemKind = "income" | "expense";

export interface PlannedItem {
  id: string;
  name: string;
  kind: ItemKind;
  /** Positive minor units. The sign comes from `kind`. */
  amount: Kurus;
  rule: RecurrenceRule;
  category?: string;
  accountId?: string;
}

export interface SettledRef {
  itemId: string;
  /** Nominal date of the occurrence. */
  nominal: IsoDate;
}

export interface VariableBudget {
  /** Monthly variable spending budget in positive minor units. */
  monthly: Kurus;
  /** Actual variable spending so far this month. */
  spentThisMonth?: Kurus;
}

export interface ForecastInput {
  today: IsoDate;
  openingBalance: Kurus;
  items: readonly PlannedItem[];
  /** Number of days, including today. */
  horizonDays: number;
  variableBudget?: VariableBudget;
  settled?: readonly SettledRef[];
  lookbackFrom?: IsoDate;
  /**
   * Scheduled and actual card charges reduce the balance in a single statement event on the
   * due date, assuming the statement is paid in full.
   */
  cards?: readonly ForecastCard[];
}

export interface ForecastCard {
  accountId: string;
  name: string;
  cycle: CardCycle;
  /** Actual card transactions, including installment purchases. */
  charges: readonly CardCharge[];
}

export interface CardEventLine {
  /** Scheduled item or card transaction ID. */
  sourceId: string;
  name: string;
  /** Signed debt. Purchases are positive and refunds are negative. */
  amount: Kurus;
  /** Charge date after any rescheduling or weekend adjustment. */
  sourceDate: IsoDate;
  /** Nominal date used to mark a scheduled occurrence as settled. */
  nominal?: IsoDate;
  index?: number;
  count?: number;
  planned: boolean;
}

export interface CardEventInfo {
  accountId: string;
  closing: IsoDate;
  lines: CardEventLine[];
}

export interface ForecastEvent {
  itemId: string;
  name: string;
  kind: ItemKind;
  /** Signed amount. Income is positive and expenses are negative. */
  amount: Kurus;
  nominal: IsoDate;
  date: IsoDate;
  overdue: boolean;
  /** Statement breakdown for a card statement event. */
  card?: CardEventInfo;
}

export interface ForecastDay {
  date: IsoDate;
  opening: Kurus;
  income: Kurus;
  /** Scheduled expenses as a negative amount. */
  expense: Kurus;
  /** Variable spending allocation, negative or zero. */
  variable: Kurus;
  closing: Kurus;
  events: ForecastEvent[];
}

export interface MonthSummary {
  month: string;
  income: Kurus;
  expense: Kurus;
  variable: Kurus;
  net: Kurus;
  /** Closing balance on the month's last day within the forecast. */
  closing: Kurus;
}

export interface Forecast {
  today: IsoDate;
  days: ForecastDay[];
  overdue: ForecastEvent[];
  /** First day with a negative closing balance. */
  firstNegativeDay: IsoDate | null;
  lowest: { date: IsoDate; balance: Kurus };
  months: MonthSummary[];
}

export class ForecastError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ForecastError";
  }
}

function validateInput(input: ForecastInput): void {
  const errors: string[] = [];
  if (!isValidIsoDate(input.today)) errors.push(`Geçersiz bugün: ${input.today}`);
  if (!Number.isSafeInteger(input.openingBalance))
    errors.push("Başlangıç bakiyesi tam sayı kuruş olmalı");
  if (!Number.isSafeInteger(input.horizonDays) || input.horizonDays < 1) {
    errors.push(`Gün sayısı pozitif tam sayı olmalı: ${String(input.horizonDays)}`);
  }
  if (input.lookbackFrom !== undefined && !isValidIsoDate(input.lookbackFrom)) {
    errors.push(`Geçersiz geriye bakış tarihi: ${input.lookbackFrom}`);
  }
  const ids = new Set<string>();
  for (const item of input.items) {
    if (ids.has(item.id)) errors.push(`Aynı kimlikte iki kalem: ${item.id}`);
    ids.add(item.id);
    if (!Number.isSafeInteger(item.amount) || item.amount < 0) {
      errors.push(`${item.name}: tutar pozitif tam sayı kuruş olmalı`);
    }
    for (const error of validateRule(item.rule)) errors.push(`${item.name}: ${error}`);
  }
  const accounts = new Set<string>();
  for (const card of input.cards ?? []) {
    if (accounts.has(card.accountId)) errors.push(`Aynı hesaba iki kart: ${card.accountId}`);
    accounts.add(card.accountId);
    for (const error of validateCycle(card.cycle)) errors.push(`${card.name}: ${error}`);
    const chargeIds = new Set<string>();
    for (const charge of card.charges) {
      if (chargeIds.has(charge.id))
        errors.push(`${card.name}: aynı kimlikte iki işlem: ${charge.id}`);
      chargeIds.add(charge.id);
      for (const error of validateCharge(charge)) errors.push(`${card.name}: ${error}`);
    }
  }
  const budget = input.variableBudget;
  if (budget) {
    if (!Number.isSafeInteger(budget.monthly) || budget.monthly < 0) {
      errors.push("Değişken bütçe pozitif tam sayı kuruş olmalı");
    }
    if (
      budget.spentThisMonth !== undefined &&
      (!Number.isSafeInteger(budget.spentThisMonth) || budget.spentThisMonth < 0)
    ) {
      errors.push("Bu ay harcanan pozitif tam sayı kuruş olmalı");
    }
  }
  if (errors.length > 0) throw new ForecastError(errors.join("; "));
}

function settledKey(itemId: string, nominal: IsoDate): string {
  return `${itemId}\u0000${nominal}`;
}

/**
 * Allocates the variable budget evenly in minor units across the month or its remaining days.
 * Any remainder goes on the last day.
 */
export function variableAllocations(
  budget: VariableBudget,
  today: IsoDate,
  horizonEnd: IsoDate,
): Map<IsoDate, Kurus> {
  const result = new Map<IsoDate, Kurus>();
  let cursor = today;
  let first = true;
  while (cursor <= horizonEnd) {
    const { year, month } = parseIsoDate(cursor);
    const monthEnd = `${cursor.slice(0, 7)}-${String(daysInMonth(year, month)).padStart(2, "0")}`;
    const remainingDays = diffDays(cursor, monthEnd) + 1;
    const pool = first
      ? Math.max(0, budget.monthly - (budget.spentThisMonth ?? 0))
      : budget.monthly;
    const shares = splitInstallments(pool, remainingDays);
    shares.forEach((share, offset) => {
      const date = addDays(cursor, offset);
      if (date <= horizonEnd) result.set(date, share);
    });
    cursor = addDays(monthEnd, 1);
    first = false;
  }
  return result;
}

export function forecast(input: ForecastInput): Forecast {
  validateInput(input);
  const { today } = input;
  const horizonEnd = addDays(today, input.horizonDays - 1);
  const settled = new Set((input.settled ?? []).map((ref) => settledKey(ref.itemId, ref.nominal)));

  const byDay = new Map<IsoDate, ForecastEvent[]>();
  const overdue: ForecastEvent[] = [];
  const windowStart =
    input.lookbackFrom !== undefined && input.lookbackFrom < today ? input.lookbackFrom : today;

  const pushEvent = (day: IsoDate, event: ForecastEvent): void => {
    const list = byDay.get(day);
    if (list) list.push(event);
    else byDay.set(day, [event]);
  };

  const cards = new Map((input.cards ?? []).map((card) => [card.accountId, card]));
  const cardStatements = new Map<string, CardStatementDraft>();
  const addCardLine = (
    key: string,
    card: ForecastCard,
    closing: IsoDate,
    due: IsoDate,
    line: CardEventLine,
  ): void => {
    let draft = cardStatements.get(key);
    if (!draft) {
      draft = { card, closing, due, lines: [] };
      cardStatements.set(key, draft);
    }
    draft.lines.push(line);
  };

  for (const card of cards.values()) {
    for (const charge of card.charges) {
      for (const installment of chargeSchedule(card.cycle, charge)) {
        const { closing, due } = installment.statement;
        if (due < today || due > horizonEnd) continue;
        addCardLine(`${card.accountId}\u0000${closing}`, card, closing, due, {
          sourceId: charge.id,
          name: charge.name,
          amount: installment.amount,
          sourceDate: charge.date,
          index: installment.index,
          count: installment.count,
          planned: false,
        });
      }
    }
  }

  for (const item of input.items) {
    const card = item.accountId !== undefined ? cards.get(item.accountId) : undefined;
    if (card) {
      // A statement due today or later may include charges from roughly two months ago.
      // Include past scheduled charges to cover the billing cycle and payment window.
      const cardStart = minDate(windowStart, addDays(input.today, -70));
      for (const occurrence of expand(item.rule, cardStart, horizonEnd)) {
        if (settled.has(settledKey(item.id, occurrence.nominal))) continue;
        const magnitude = occurrence.amount ?? item.amount;
        const debt = item.kind === "income" ? -magnitude : magnitude;
        const { closing, due } = statementFor(card.cycle, occurrence.date);
        // Automatic card charges on statements already due are treated as paid.
        if (due < today || due > horizonEnd) continue;
        addCardLine(`${card.accountId}\u0000${closing}`, card, closing, due, {
          sourceId: item.id,
          name: item.name,
          amount: debt,
          sourceDate: occurrence.date,
          nominal: occurrence.nominal,
          planned: true,
        });
      }
      continue;
    }
    for (const occurrence of expand(item.rule, windowStart, horizonEnd)) {
      if (settled.has(settledKey(item.id, occurrence.nominal))) continue;
      const magnitude = occurrence.amount ?? item.amount;
      const isOverdue = occurrence.date < today;
      const event: ForecastEvent = {
        itemId: item.id,
        name: item.name,
        kind: item.kind,
        amount: item.kind === "income" ? magnitude : -magnitude,
        nominal: occurrence.nominal,
        date: occurrence.date,
        overdue: isOverdue,
      };
      if (isOverdue) overdue.push(event);
      if (isOverdue && item.kind === "income") continue;
      pushEvent(isOverdue ? today : occurrence.date, event);
    }
  }

  for (const draft of cardStatements.values()) {
    const event = statementEvent(draft);
    if (event) pushEvent(draft.due, event);
  }

  const variable = input.variableBudget
    ? variableAllocations(input.variableBudget, today, horizonEnd)
    : new Map<IsoDate, Kurus>();

  const days: ForecastDay[] = [];
  let balance = input.openingBalance;
  let firstNegativeDay: IsoDate | null = null;
  let lowest = { date: today, balance: input.openingBalance };
  for (let offset = 0; offset < input.horizonDays; offset++) {
    const date = addDays(today, offset);
    const events = (byDay.get(date) ?? []).sort(
      (a, b) => b.amount - a.amount || a.name.localeCompare(b.name, "tr"),
    );
    let income = 0;
    let expense = 0;
    for (const event of events) {
      if (event.amount >= 0) income += event.amount;
      else expense += event.amount;
    }
    const variableShare = -(variable.get(date) ?? 0);
    const opening = balance;
    balance = opening + income + expense + variableShare;
    assertKurus(balance, "bakiye");
    days.push({
      date,
      opening,
      income,
      expense,
      variable: variableShare,
      closing: balance,
      events,
    });
    if (firstNegativeDay === null && balance < 0) firstNegativeDay = date;
    if (offset === 0 || balance < lowest.balance) lowest = { date, balance };
  }

  return { today, days, overdue, firstNegativeDay, lowest, months: summarizeMonths(days) };
}

interface CardStatementDraft {
  card: ForecastCard;
  closing: IsoDate;
  due: IsoDate;
  lines: CardEventLine[];
}

/** Builds a single statement event, or returns null if the total is zero. */
function statementEvent(draft: CardStatementDraft): ForecastEvent | null {
  let total = 0;
  for (const line of draft.lines) total += line.amount;
  assertKurus(total, "ekstre toplamı");
  // A nonpositive balance requires no payment.
  // Excess refunds stay on the card as credit and do not increase cash.
  if (total <= 0) return null;
  const lines = [...draft.lines].sort(
    (a, b) =>
      (a.sourceDate < b.sourceDate ? -1 : a.sourceDate > b.sourceDate ? 1 : 0) ||
      a.name.localeCompare(b.name, "tr"),
  );
  return {
    itemId: `card:${draft.card.accountId}:${draft.due}`,
    name: `${draft.card.name} ekstresi`,
    kind: total > 0 ? "expense" : "income",
    amount: -total,
    nominal: draft.closing,
    date: draft.due,
    overdue: false,
    card: { accountId: draft.card.accountId, closing: draft.closing, lines },
  };
}

export function summarizeMonths(days: readonly ForecastDay[]): MonthSummary[] {
  const months = new Map<string, MonthSummary>();
  for (const day of days) {
    const key = monthKey(day.date);
    let summary = months.get(key);
    if (!summary) {
      summary = { month: key, income: 0, expense: 0, variable: 0, net: 0, closing: 0 };
      months.set(key, summary);
    }
    summary.income += day.income;
    summary.expense += day.expense;
    summary.variable += day.variable;
    summary.net += day.income + day.expense + day.variable;
    summary.closing = day.closing;
  }
  return [...months.values()];
}

/**
 * Maximum extra cash that can be spent today without going negative through `until`, inclusive.
 * The forecast already includes variable spending. Defaults to the end of the forecast.
 */
export function spendable(result: Forecast, until?: IsoDate): Kurus {
  let min: number | null = null;
  for (const day of result.days) {
    if (until !== undefined && day.date > until) break;
    if (min === null || day.closing < min) min = day.closing;
  }
  return Math.max(0, min ?? 0);
}

/** First income event on or after `from`, or null. */
export function nextIncome(result: Forecast, from: IsoDate = result.today): ForecastEvent | null {
  for (const day of result.days) {
    if (day.date < from) continue;
    const income = day.events.find((event) => event.kind === "income" && !event.overdue);
    if (income) return income;
  }
  return null;
}
