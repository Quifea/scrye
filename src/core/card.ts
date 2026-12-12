/**
 * Kredi kartı ekstre döngüsü: harcamanın hangi ekstreye girdiği ve o ekstrenin son ödeme günü.
 *
 * Kurallar:
 *   - M ayının kesim tarihi = hesap kesim günü, ayın son gününe kırpılmış (31 → şubatta 28/29).
 *   - Kesim gününe kadar (dahil) yapılan harcama o ayın ekstresine, sonrası ertesi ayınkine girer.
 *   - Son ödeme = kesimden kesin olarak sonraki, ayın günü son ödeme gününe (o ayda kırpılmış)
 *     eşit ilk tarih. Ardından hafta sonu kaydırması (varsayılan: sonraki pazartesi).
 *   - Son ödemenin kaydırılması harcamanın hangi ekstreye girdiğini değiştirmez.
 */
import {
  addMonthsToYearMonth,
  daysInMonth,
  formatIsoDate,
  isValidIsoDate,
  parseIsoDate,
  type IsoDate,
} from "./date";
import { splitInstallments, type Kurus } from "./money";
import { shiftForWeekend, type WeekendPolicy } from "./recurrence";

export interface CardCycle {
  /** Hesap kesim günü (1-31). */
  statementDay: number;
  /** Son ödeme günü (1-31). */
  dueDay: number;
  /** Son ödeme hafta sonuna düşerse; varsayılan "after". */
  weekend?: WeekendPolicy;
}

export interface Statement {
  /** Kesim tarihi. */
  closing: IsoDate;
  /** Son ödeme tarihi (hafta sonu kaydırması sonrası). */
  due: IsoDate;
}

export interface CardCharge {
  id: string;
  name: string;
  date: IsoDate;
  /** Pozitif kuruş, toplam. */
  amount: Kurus;
  /** income = iade. Varsayılan expense. */
  kind?: "expense" | "income";
  /** 1..48, varsayılan 1. */
  installments?: number;
}

export interface CardInstallment {
  chargeId: string;
  name: string;
  /** 1'den başlar. */
  index: number;
  count: number;
  /** İşaretli: harcama +borç, iade −borç. */
  amount: Kurus;
  sourceDate: IsoDate;
  statement: Statement;
}

export interface StatementGroup {
  statement: Statement;
  /** İşaretli borç. */
  total: Kurus;
  lines: CardInstallment[];
}

export class CardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CardError";
  }
}

export const MAX_INSTALLMENTS = 48;

function isDayOfMonth(value: unknown): boolean {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 31;
}

/** Kart döngüsünü doğrular; sorun yoksa boş liste döner. */
export function validateCycle(cycle: CardCycle): string[] {
  const errors: string[] = [];
  if (!isDayOfMonth(cycle.statementDay)) {
    errors.push(`Hesap kesim günü 1-31 arası tam sayı olmalı: ${String(cycle.statementDay)}`);
  }
  if (!isDayOfMonth(cycle.dueDay)) {
    errors.push(`Son ödeme günü 1-31 arası tam sayı olmalı: ${String(cycle.dueDay)}`);
  }
  if (cycle.weekend !== undefined && !["none", "before", "after"].includes(cycle.weekend)) {
    errors.push(`Geçersiz hafta sonu davranışı: ${String(cycle.weekend)}`);
  }
  return errors;
}

/** Kart işlemini doğrular; sorun yoksa boş liste döner. */
export function validateCharge(charge: CardCharge): string[] {
  const errors: string[] = [];
  const label = charge.name || charge.id;
  if (!isValidIsoDate(charge.date)) errors.push(`${label}: geçersiz tarih: ${charge.date}`);
  if (!Number.isSafeInteger(charge.amount) || charge.amount < 0) {
    errors.push(`${label}: tutar pozitif tam sayı kuruş olmalı`);
  }
  if (charge.kind !== undefined && charge.kind !== "expense" && charge.kind !== "income") {
    errors.push(`${label}: geçersiz tür: ${String(charge.kind)}`);
  }
  const count = charge.installments;
  if (count !== undefined && (!Number.isInteger(count) || count < 1 || count > MAX_INSTALLMENTS)) {
    errors.push(
      `${label}: taksit sayısı 1-${MAX_INSTALLMENTS} arası tam sayı olmalı: ${String(count)}`,
    );
  }
  return errors;
}

function assertCycle(cycle: CardCycle): void {
  const errors = validateCycle(cycle);
  if (errors.length > 0) throw new CardError(errors.join("; "));
}

/** (year, month) ayının ekstresi. */
function statementOfMonth(cycle: CardCycle, year: number, month: number): Statement {
  const closingDay = Math.min(cycle.statementDay, daysInMonth(year, month));
  const closing = formatIsoDate({ year, month, day: closingDay });
  const sameMonthDue = Math.min(cycle.dueDay, daysInMonth(year, month));
  let dueDate: IsoDate;
  if (sameMonthDue > closingDay) {
    dueDate = formatIsoDate({ year, month, day: sameMonthDue });
  } else {
    const next = addMonthsToYearMonth(year, month, 1);
    dueDate = formatIsoDate({
      ...next,
      day: Math.min(cycle.dueDay, daysInMonth(next.year, next.month)),
    });
  }
  return { closing, due: shiftForWeekend(dueDate, cycle.weekend ?? "after") };
}

/** Harcamanın kesim ayı. */
function closingMonthOf(cycle: CardCycle, purchase: IsoDate): { year: number; month: number } {
  const { year, month, day } = parseIsoDate(purchase);
  const closingDay = Math.min(cycle.statementDay, daysInMonth(year, month));
  return day <= closingDay ? { year, month } : addMonthsToYearMonth(year, month, 1);
}

/** Harcamanın girdiği ekstre. */
export function statementFor(cycle: CardCycle, purchase: IsoDate): Statement {
  return nthStatementAfter(cycle, purchase, 0);
}

/** Harcamanın girdiği ekstreden n sonraki ekstre (n = 0 → statementFor). */
export function nthStatementAfter(cycle: CardCycle, purchase: IsoDate, n: number): Statement {
  assertCycle(cycle);
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new CardError(`Ekstre sırası negatif olmayan tam sayı olmalı: ${String(n)}`);
  }
  const first = closingMonthOf(cycle, purchase);
  const target = addMonthsToYearMonth(first.year, first.month, n);
  return statementOfMonth(cycle, target.year, target.month);
}

/** İşlemin taksitleri: i. taksit (1'den) harcamanın ekstresinden i−1 sonraki ekstreye girer. */
export function chargeSchedule(cycle: CardCycle, charge: CardCharge): CardInstallment[] {
  assertCycle(cycle);
  const errors = validateCharge(charge);
  if (errors.length > 0) throw new CardError(errors.join("; "));
  const count = charge.installments ?? 1;
  const sign = charge.kind === "income" ? -1 : 1;
  return splitInstallments(charge.amount, count).map((part, i) => ({
    chargeId: charge.id,
    name: charge.name,
    index: i + 1,
    count,
    amount: part === 0 ? 0 : sign * part,
    sourceDate: charge.date,
    statement: nthStatementAfter(cycle, charge.date, i),
  }));
}

/** İşlemleri ekstrelere toplar; son ödeme tarihine göre sıralı. */
export function groupStatements(
  cycle: CardCycle,
  charges: readonly CardCharge[],
): StatementGroup[] {
  const groups = new Map<IsoDate, StatementGroup>();
  for (const charge of charges) {
    for (const line of chargeSchedule(cycle, charge)) {
      let group = groups.get(line.statement.closing);
      if (!group) {
        group = { statement: line.statement, total: 0, lines: [] };
        groups.set(line.statement.closing, group);
      }
      group.total += line.amount;
      group.lines.push(line);
    }
  }
  return [...groups.values()].sort((a, b) =>
    a.statement.due < b.statement.due ? -1 : a.statement.due > b.statement.due ? 1 : 0,
  );
}

/**
 * Son ödeme tarihi `from` ve sonrası olan taksitlerin toplam borcu (işaretli).
 * Bugünkü bakiyeden geri eklemek için.
 */
export function debtDueFrom(
  cycle: CardCycle,
  charges: readonly CardCharge[],
  from: IsoDate,
): Kurus {
  if (!isValidIsoDate(from)) throw new CardError(`Geçersiz tarih: ${from}`);
  let total = 0;
  for (const charge of charges) {
    for (const line of chargeSchedule(cycle, charge)) {
      if (line.statement.due >= from) total += line.amount;
    }
  }
  return total;
}
