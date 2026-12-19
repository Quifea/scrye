/**
 * Calculates balances, forecast inputs, calendar grids, identifiers, and localized text.
 * Formatting defaults to the active UI language.
 */
import {
  addDays,
  addMonths,
  debtDueFrom,
  splitInstallments,
  daysInMonth,
  forecast,
  formatMoneyText,
  nextOccurrences,
  parseMoney,
  parseIsoDate,
  sumMoney,
  weekday,
  type CardCharge,
  type CardCycle,
  type Forecast,
  type ForecastCard,
  type ForecastEvent,
  type IsoDate,
  type Kurus,
  type Occurrence,
  type RecurrenceRule,
  type SettledRef,
  type PlannedItem,
  type Weekday,
} from "@/core";
import { getLang, localeOf, t, t as dictOf, type Lang } from "@/i18n";
import {
  ID_PATTERN,
  type Account,
  type ItemGroup,
  type ScryeData,
  type Transaction,
} from "@/storage";
import { currencySymbol, formatAmount, getCurrency, hiddenAmount } from "./currency";

/** Month name, with January as 1. */
export function monthName(month: number, lang: Lang = getLang()): string {
  return t(lang).date.months[month - 1] ?? "";
}

/** Short or long weekday name, with Monday as 1. */
export function weekdayName(w: Weekday, form: "short" | "long", lang: Lang = getLang()): string {
  const d = t(lang).date;
  return (form === "short" ? d.weekdaysShort : d.weekdaysLong)[w - 1] ?? "";
}

/** Built-in categories for the supplied language. */
export function defaultCategories(lang: Lang = getLang()): string[] {
  return [...t(lang).categories.defaults];
}

// ---------- Display text ----------

/** Day and month, such as "14 December". */
export function dayMonth(date: IsoDate, lang: Lang = getLang()): string {
  const { month, day } = parseIsoDate(date);
  return t(lang).date.dayMonth(day, month);
}

/** Compact day and month, such as "10 Dec". */
export function dayMonthShort(date: IsoDate, lang: Lang = getLang()): string {
  const { month, day } = parseIsoDate(date);
  return t(lang).date.dayMonthShort(day, month);
}

/** Full date with weekday. */
export function fullDate(date: IsoDate, lang: Lang = getLang()): string {
  return `${dayMonth(date, lang)} ${date.slice(0, 4)}, ${weekdayName(weekday(date), "long", lang)}`;
}

/** Day, month, and weekday. */
export function dayMonthWeekday(date: IsoDate, lang: Lang = getLang()): string {
  return `${dayMonth(date, lang)}, ${weekdayName(weekday(date), "long", lang)}`;
}

/** Full date without weekday. */
export function dayMonthYear(date: IsoDate, lang: Lang = getLang()): string {
  return `${dayMonth(date, lang)} ${parseIsoDate(date).year}`;
}

/** Month and year. */
export function monthTitle(ym: string, lang: Lang = getLang()): string {
  const [y, m] = ym.split("-").map(Number);
  return t(lang).date.monthYear(m ?? 1, y ?? 0);
}

// ---------- Privacy ----------

let amountsAreHidden = false;
export function setAmountsHidden(hidden: boolean): void {
  amountsAreHidden = hidden;
}
export function amountsHidden(): boolean {
  return amountsAreHidden;
}

const bare = {
  tr: new Intl.NumberFormat(localeOf("tr"), { maximumFractionDigits: 0 }),
  en: new Intl.NumberFormat(localeOf("en"), { maximumFractionDigits: 0 }),
};

/** Formats the full amount with a true minus sign and an optional plus sign. */
export function money(
  kurus: Kurus,
  opts: { signed?: boolean; currency?: string; lang?: Lang } = {},
): string {
  const { currency = getCurrency(), lang = getLang() } = opts;
  if (amountsAreHidden) return hiddenAmount(currency, lang);
  const text = formatAmount(Math.abs(kurus), currency, lang);
  if (kurus < 0) return `−${text}`;
  return opts.signed && kurus > 0 ? `+${text}` : text;
}

/** Compact calendar amount without fractional units. Rounded zero has no minus sign. */
export function moneyShort(kurus: Kurus, lang: Lang = getLang(), currency = getCurrency()): string {
  if (amountsAreHidden) return hiddenAmount(currency, lang);
  const text = formatAmount(Math.abs(kurus), currency, lang, 0);
  return kurus <= -50 ? `−${text}` : text;
}

/** Compact amount without a currency symbol or sign. */
export function moneyBare(kurus: Kurus, lang: Lang = getLang()): string {
  if (amountsAreHidden) return "••••";
  return bare[lang].format(formatMoneyText(Math.abs(kurus)) as `${number}`);
}

/** English amounts use optional comma grouping and a decimal point. */
const EN_GROUPED = /^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/;

/**
 * Normalizes localized amounts for parseMoney. Turkish accepts either a decimal comma or
 * point. English accepts commas only as thousands separators.
 */
export function normalizeAmount(text: string, lang: Lang = getLang()): string {
  const t = text.replaceAll(currencySymbol(getCurrency(), lang), "").replace(/[\s₺]/g, "");
  if (lang === "en") return EN_GROUPED.test(t) ? t.replace(/,/g, "") : t;
  if (t.includes(",")) return t.replace(/\./g, "").replace(",", ".");
  // A single point followed by one or two digits is decimal. Other points group thousands.
  return /^\d+\.\d{1,2}$/.test(t) ? t : t.replace(/\./g, "");
}

/** Caps manual entry at 999,999,999.99 to catch accidental extra digits. */
export const MAX_AMOUNT: Kurus = 99_999_999_999;

/** Returns positive minor units, or null for invalid, zero, or excessive amounts. */
export function parseAmount(text: string, lang: Lang = getLang()): Kurus | null {
  try {
    const k = parseMoney(normalizeAmount(text, lang));
    return k > 0 && k <= MAX_AMOUNT ? k : null;
  } catch {
    return null;
  }
}

/** Formats minor units for localized input and omits zero fractional digits. */
export function amountInput(kurus: Kurus, lang: Lang = getLang()): string {
  const abs = Math.abs(kurus);
  const frac = abs % 100;
  const point = lang === "en" ? "." : ",";
  return frac
    ? `${Math.trunc(abs / 100)}${point}${String(frac).padStart(2, "0")}`
    : String(abs / 100);
}

/** Formats the day of the month with its localized ordinal suffix. */
export function daySuffix(n: number, lang: Lang = getLang()): string {
  return t(lang).date.daySuffix(n);
}

/** Summarizes a recurrence rule in one sentence. */
export function describeRule(rule: RecurrenceRule, lang: Lang = getLang()): string {
  const r = t(lang).rule;
  const every = rule.interval && rule.interval > 1 ? rule.interval : 1;
  const start = parseIsoDate(rule.start);
  let text: string;
  switch (rule.freq) {
    case "once":
      return r.once(dayMonthYear(rule.start, lang));
    case "weekly": {
      const days = (rule.weekdays ?? [weekday(rule.start)]).map((d) =>
        weekdayName(d, "long", lang),
      );
      text = r.weekly(every, days);
      break;
    }
    case "monthly": {
      text = r.monthly(every, (rule.monthDays ?? [start.day]).map(r.monthDay));
      break;
    }
    case "yearly":
      text = r.yearly(dayMonth(rule.start, lang));
      break;
  }
  if (rule.count) text += r.times(rule.count);
  else if (rule.end) text += r.until(dayMonthYear(rule.end, lang));
  return text;
}

// ---------- Accounts ----------

/** A card with either cycle date missing behaves like a regular account. */
export function cardCycleOf(account: Account): CardCycle | undefined {
  return account.type === "card" && account.statementDay && account.dueDay
    ? { statementDay: account.statementDay, dueDay: account.dueDay }
    : undefined;
}

/** Parses an integer day of the month from 1 through 31. */
export function parseMonthDay(text: string): number | undefined {
  const n = /^\d{1,2}$/.test(text.trim()) ? Number(text.trim()) : NaN;
  return n >= 1 && n <= 31 ? n : undefined;
}

export type CardDaysEdit =
  { kind: "same" } | { kind: "invalid" } | { kind: "save"; account: Account };

/**
 * Applies both card cycle fields in one account update to avoid writing a partial state.
 * A blank field clears that date.
 */
export function cardDaysEdit(account: Account, statement: string, due: string): CardDaysEdit {
  const s = parseMonthDay(statement);
  const d = parseMonthDay(due);
  if ((statement.trim() && !s) || (due.trim() && !d)) return { kind: "invalid" };
  if (s === account.statementDay && d === account.dueDay) return { kind: "same" };
  const next: Account = { ...account };
  if (s) next.statementDay = s;
  else delete next.statementDay;
  if (d) next.dueDay = d;
  else delete next.dueDay;
  return { kind: "save", account: next };
}

function chargeOf(t: Transaction): CardCharge {
  const charge: CardCharge = {
    id: t.id,
    name: t.note || t.category || dictOf().ledger.cardCharge,
    date: t.date,
    amount: t.amount,
    kind: t.kind,
  };
  if (t.installments && t.installments > 1) charge.installments = t.installments;
  return charge;
}

/**
 * Collects cycles and card transactions, with optional scenario spending. upTo limits
 * transactions for balance calculations. Forecasts can include future transactions.
 */
export function forecastCards(
  data: ScryeData,
  upTo?: IsoDate,
  extra: readonly { accountId: string; charge: CardCharge }[] = [],
): ForecastCard[] {
  return data.accounts.flatMap((a) => {
    const cycle = cardCycleOf(a);
    if (!cycle) return [];
    const charges = [
      ...data.transactions
        .filter((t) => t.accountId === a.id && (upTo === undefined || t.date <= upTo))
        .map(chargeOf),
      ...extra.filter((e) => e.accountId === a.id).map((e) => e.charge),
    ];
    return [{ accountId: a.id, name: a.name, cycle, charges }];
  });
}

/**
 * Includes an opening balance starting on the opening date. Without a date, it applies
 * to all balance dates.
 */
export function openedBy(account: Account, date: IsoDate): boolean {
  return account.openingDate === undefined || account.openingDate <= date;
}

/**
 * Adds opening balances and transactions through the date. Adds back unpaid card
 * installments because cash leaves on the statement due date.
 */
export function currentBalance(data: ScryeData, today: IsoDate): Kurus {
  const notYetDue = forecastCards(data, today).map((c) => debtDueFrom(c.cycle, c.charges, today));
  return sumMoney([
    ...data.accounts.map((a) => (openedBy(a, today) ? (a.openingBalance ?? 0) : 0)),
    ...data.transactions
      .filter((t) => t.date <= today)
      .map((t) => (t.kind === "income" ? t.amount : -t.amount)),
    ...notYetDue,
  ]);
}

export function settledRefs(data: ScryeData): SettledRef[] {
  return data.transactions.flatMap((t) =>
    t.itemId && t.planned ? [{ itemId: t.itemId, nominal: t.planned }] : [],
  );
}

/**
 * Unlinked expenses this month reduce the variable budget. Installments are tracked
 * separately through statements.
 */
export function variableSpent(data: ScryeData, today: IsoDate): Kurus {
  const month = today.slice(0, 7);
  return sumMoney(
    data.transactions
      .filter(
        (t) =>
          t.kind === "expense" &&
          !t.itemId &&
          !t.installments &&
          t.date.startsWith(month) &&
          t.date <= today,
      )
      .map((t) => t.amount),
  );
}

/** Unsaved purchase scenario used for the alternate forecast line. */
export interface Scenario {
  name: string;
  /** Positive total in minor currency units. */
  amount: Kurus;
  installments: number;
  date: IsoDate;
  /** Schedules installments on card statements or monthly from the purchase date. */
  accountId?: string;
}

export const SCENARIO_ID = "senaryo";

export function buildForecast(
  data: ScryeData,
  today: IsoDate,
  horizonDays = 120,
  scenario?: Scenario,
): Forecast {
  const budget = data.config.variableBudget;
  const account = scenario && data.accounts.find((a) => a.id === scenario.accountId);
  const onCard = scenario && account && cardCycleOf(account) ? scenario : undefined;
  const extraItems: PlannedItem[] =
    scenario && !onCard
      ? splitInstallments(scenario.amount, Math.max(1, scenario.installments)).map((amount, i) => ({
          id: `${SCENARIO_ID}-${i + 1}`,
          name: scenario.name,
          kind: "expense",
          amount,
          rule: { freq: "once", start: addMonths(scenario.date, i) },
        }))
      : [];
  // Model future non-card transactions as one-time items on their recorded dates.
  const d = dictOf();
  const cardIds = new Set(data.accounts.filter((a) => cardCycleOf(a)).map((a) => a.id));
  const futureItems: PlannedItem[] = data.transactions
    .filter((t) => t.date > today && !(t.accountId && cardIds.has(t.accountId)))
    .map((t) => ({
      id: `islem:${t.id}`,
      name: t.note || t.category || (t.kind === "income" ? d.common.income : d.common.spending),
      kind: t.kind,
      amount: t.amount,
      rule: { freq: "once", start: t.date },
    }));
  const extraCharges = onCard
    ? [
        {
          accountId: onCard.accountId!,
          charge: {
            id: SCENARIO_ID,
            name: onCard.name,
            date: onCard.date,
            amount: onCard.amount,
            installments: Math.max(1, onCard.installments),
          },
        },
      ]
    : [];
  const result = forecast({
    today,
    openingBalance: currentBalance(data, today),
    cards: forecastCards(data, undefined, extraCharges),
    items: [...data.items, ...futureItems, ...extraItems],
    horizonDays,
    settled: settledRefs(data),
    lookbackFrom: `${today.slice(0, 7)}-01`,
    variableBudget: budget
      ? { monthly: budget, spentThisMonth: variableSpent(data, today) }
      : undefined,
  });
  // Localize the statement event name for display.
  const accountNames = new Map(data.accounts.map((a) => [a.id, a.name]));
  for (const day of result.days) {
    for (const e of day.events) {
      const card = e.card && accountNames.get(e.card.accountId);
      if (card) e.name = d.upcoming.statementName(card);
    }
  }
  return result;
}

/**
 * Combines configured or built-in categories with names used by existing data.
 * The built-in list follows the data folder language.
 */
export function categoriesOf(
  data: ScryeData,
  lang: Lang = data.config.lang ?? getLang(),
): string[] {
  const base: string[] = data.config.categories ?? defaultCategories(lang);
  const seen = new Set(base.map((c) => c.toLocaleLowerCase("tr")));
  const extra: string[] = [];
  for (const c of [
    ...data.items.map((i) => i.category),
    ...data.transactions.map((t) => t.category),
  ]) {
    if (!c) continue;
    const key = c.toLocaleLowerCase("tr");
    if (!seen.has(key)) {
      seen.add(key);
      extra.push(c);
    }
  }
  return [...base, ...extra];
}

/**
 * Looks up the suggested category in the UI language first, then the other language.
 * Returns the listed spelling when found, or the group's default name.
 */
export function groupCategory(
  group: ItemGroup | "none",
  categories: readonly string[],
  lang: Lang = getLang(),
): string {
  if (group === "none") return "";
  const other: Lang = lang === "tr" ? "en" : "tr";
  const names = [...t(lang).categories[group], ...t(other).categories[group]];
  for (const name of names) {
    const key = name.toLocaleLowerCase("tr");
    const found = categories.find((c) => c.toLocaleLowerCase("tr") === key);
    if (found) return found;
  }
  return names[0]!;
}

// ---------- Calendar ----------

export interface CalendarCell {
  date: IsoDate;
  inMonth: boolean;
}

/** Full Monday-based weeks covering a YYYY-MM month. */
export function monthCells(ym: string): CalendarCell[] {
  const first = `${ym}-01`;
  const { year, month } = parseIsoDate(first);
  const last = `${ym}-${String(daysInMonth(year, month)).padStart(2, "0")}`;
  const start = addDays(first, -(weekday(first) - 1));
  const end = addDays(last, 7 - weekday(last));
  const cells: CalendarCell[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    cells.push({ date: d, inMonth: d.startsWith(ym) });
  }
  return cells;
}

export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Returns the next n occurrence dates for a valid rule. */
export function previewDates(rule: RecurrenceRule, from: IsoDate, n = 5): Occurrence[] {
  try {
    return nextOccurrences(rule, from, n);
  } catch {
    return [];
  }
}

// ---------- Identifiers ----------

const TR_ASCII: Record<string, string> = {
  ç: "c",
  ğ: "g",
  ı: "i",
  i: "i",
  ö: "o",
  ş: "s",
  ü: "u",
  â: "a",
  î: "i",
  û: "u",
};

/** Builds an ASCII filename from a name. */
export function slugify(name: string): string {
  const ascii = name
    .toLocaleLowerCase("tr")
    .replace(/['’]/g, "")
    .replace(/[çğıöşüâîû]/g, (c) => TR_ASCII[c] ?? c)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ");
  const slug = ascii
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
  return slug || "kalem";
}

/** Adds a numeric suffix when base is already taken. */
export function uniqueId(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const id = `${base}-${n}`;
    if (!taken.has(id)) return id;
  }
}

/** Transaction ID in t-YYYYMMDD-xxxx format with four random base-36 characters. */
export function newTransactionId(
  date: IsoDate,
  taken: ReadonlySet<string>,
  random = Math.random,
): string {
  const day = date.replaceAll("-", "");
  for (;;) {
    const tail = Math.floor(random() * 36 ** 4)
      .toString(36)
      .padStart(4, "0");
    const id = `t-${day}-${tail}`;
    if (!taken.has(id) && ID_PATTERN.test(id)) return id;
  }
}

// ---------- Recording payments ----------

/**
 * Only due or overdue recurring occurrences support one-click payment. Early payment
 * requires the dialog because it moves cash into today's balance and out of the occurrence
 * month's forecast. Statements and recorded future transactions have no payment action.
 */
export function quickPayable(event: ForecastEvent, today: IsoDate): boolean {
  return !event.card && !event.itemId.startsWith("islem:") && event.date <= today;
}

/** Uses the occurrence date for past payments and today for early payments. */
export function payDate(event: ForecastEvent, today: IsoDate): IsoDate {
  return event.date < today ? event.date : today;
}

/** Builds the transaction that settles a planned event and reserves its new ID. */
export function paymentFor(
  event: ForecastEvent,
  data: ScryeData,
  today: IsoDate,
  taken: Set<string>,
): Transaction {
  const item = data.items.find((i) => i.id === event.itemId);
  const date = payDate(event, today);
  const id = newTransactionId(date, taken);
  taken.add(id);
  return {
    id,
    date,
    kind: event.kind,
    amount: Math.abs(event.amount),
    accountId: item?.accountId,
    category: item?.category,
    itemId: event.itemId,
    planned: event.nominal,
  };
}
