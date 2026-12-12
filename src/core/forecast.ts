/**
 * Tahmin: bugünkü bakiyeden başlayıp kurallar ve değişken harcama bütçesiyle
 * her günün kapanış bakiyesini hesaplar.
 *
 * Kabuller:
 *   - `openingBalance`, bugünün başındaki gerçek bakiyedir; bugünkü planlı kalemler henüz olmamıştır.
 *   - Gerçekleşmiş (ödenmiş) tekrarlar `settled` ile verilir ve tahmine girmez.
 *   - `lookbackFrom` verilirse, o tarihten dünkü güne kadar işaretlenmemiş tekrarlar "gecikmiş"
 *     listesine girer. Temkinli taraf seçilir: gecikmiş gider bugüne yazılır (ödeme hâlâ
 *     yapılacak), gecikmiş gelir bakiyeye eklenmez (gelmemiş olabilir, gelmişse zaten bakiyededir).
 *   - Değişken harcama bütçesi (market, ulaşım…) her aya gün gün eşit yayılır; bu ayın
 *     kalan kısmı, bu ay şimdiye kadar harcanandan sonra kalan bütçedir.
 *   - Kredi kartı harcaması bankadan ekstrenin son ödeme gününde çıkar; ekstre tam ödenir.
 *     Karta bağlı planlı kalemler otomatik çekilir (abonelik): gecikmiş sayılmaz; son ödemesi
 *     bugünden önce olan ekstre ödenmiş kabul edilir ve tahmine girmez.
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
  /** Pozitif kuruş; yön `kind`'dan gelir. */
  amount: Kurus;
  rule: RecurrenceRule;
  category?: string;
  accountId?: string;
}

export interface SettledRef {
  itemId: string;
  /** Tekrarın nominal tarihi. */
  nominal: IsoDate;
}

export interface VariableBudget {
  /** Aylık değişken harcama bütçesi (pozitif kuruş). */
  monthly: Kurus;
  /** Bu ay şimdiye kadar gerçekleşen değişken harcama. */
  spentThisMonth?: Kurus;
}

export interface ForecastInput {
  today: IsoDate;
  openingBalance: Kurus;
  items: readonly PlannedItem[];
  /** Bugün dahil kaç gün. */
  horizonDays: number;
  variableBudget?: VariableBudget;
  settled?: readonly SettledRef[];
  lookbackFrom?: IsoDate;
  /**
   * Kredi kartları. Kart hesabına bağlı planlı kalemler ve kart işlemleri kendi günlerinde değil,
   * ekstrenin son ödeme gününde tek olay olarak bakiyeden düşer (ekstre tam ödenir varsayılır).
   */
  cards?: readonly ForecastCard[];
}

export interface ForecastCard {
  accountId: string;
  name: string;
  cycle: CardCycle;
  /** Gerçekleşmiş kart işlemleri (taksitli olabilir). */
  charges: readonly CardCharge[];
}

export interface CardEventLine {
  /** Planlı kalemin ya da kart işleminin kimliği. */
  sourceId: string;
  name: string;
  /** İşaretli borç: harcama +, iade −. */
  amount: Kurus;
  /** Harcamanın tarihi (planlı kalemde taşınmış/kaydırılmış gerçek tarih). */
  sourceDate: IsoDate;
  /** Planlı kalemde tekrarın nominal tarihi (gerçekleşti işaretlemek için). */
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
  /** İşaretli: gelir +, gider −. */
  amount: Kurus;
  nominal: IsoDate;
  date: IsoDate;
  overdue: boolean;
  /** Kart ekstresi olayıysa ekstrenin dökümü. */
  card?: CardEventInfo;
}

export interface ForecastDay {
  date: IsoDate;
  opening: Kurus;
  income: Kurus;
  /** Planlı giderler, negatif. */
  expense: Kurus;
  /** Değişken harcama payı, negatif ya da 0. */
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
  /** Ayın tahmin penceresindeki son günün kapanışı. */
  closing: Kurus;
}

export interface Forecast {
  today: IsoDate;
  days: ForecastDay[];
  overdue: ForecastEvent[];
  /** Kapanışı ilk kez sıfırın altına inen gün. */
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
 * Değişken bütçenin gün paylarını üretir (pozitif kuruş). Ay içinde paylar eşittir;
 * bölünemeyen kalan ayın (ya da bu ayın kalanının) son gününe eklenir.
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
      // Son ödemesi bugün ya da sonra olan ekstre, en çok ~2 ay önceki harcamayı içerir
      // (kesimden önceki ay + kesimden son ödemeye kadar); geçen ayın tekrarları da girsin.
      const cardStart = minDate(windowStart, addDays(input.today, -70));
      for (const occurrence of expand(item.rule, cardStart, horizonEnd)) {
        if (settled.has(settledKey(item.id, occurrence.nominal))) continue;
        const magnitude = occurrence.amount ?? item.amount;
        const debt = item.kind === "income" ? -magnitude : magnitude;
        const { closing, due } = statementFor(card.cycle, occurrence.date);
        // Kart kalemi otomatik çekilir: son ödemesi geçmiş ekstre ödenmiştir, gecikme yoktur.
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

/** Ekstre taslağından tek olay; toplam sıfırsa null. */
function statementEvent(draft: CardStatementDraft): ForecastEvent | null {
  let total = 0;
  for (const line of draft.lines) total += line.amount;
  assertKurus(total, "ekstre toplamı");
  // Sıfır ya da eksi (iade borçtan büyük): ödeme yok. Fazla iade kartta alacak olarak kalır;
  // temkinli taraf: nakde dönmüş sayılmaz.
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
 * Bugün ek olarak harcanabilecek en büyük tutar: `until` gününe kadar (dahil) hiçbir gün
 * eksiye düşmeden. Değişken bütçe zaten tahmine dahildir. Varsayılan: tahmin sonu.
 */
export function spendable(result: Forecast, until?: IsoDate): Kurus {
  let min: number | null = null;
  for (const day of result.days) {
    if (until !== undefined && day.date > until) break;
    if (min === null || day.closing < min) min = day.closing;
  }
  return Math.max(0, min ?? 0);
}

/** `from` gününden (dahil) sonraki ilk gelir olayı; yoksa null. */
export function nextIncome(result: Forecast, from: IsoDate = result.today): ForecastEvent | null {
  for (const day of result.days) {
    if (day.date < from) continue;
    const income = day.events.find((event) => event.kind === "income" && !event.overdue);
    if (income) return income;
  }
  return null;
}
