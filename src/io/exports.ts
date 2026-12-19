/**
 * Exports data as JSON for other tools or CSV for Turkish Excel.
 * Amounts are decimal strings in JSON ("12500.00") and use a comma in CSV ("12500,00").
 */
import { formatMoneyText, type Kurus, type RecurrenceException } from "../core";
import { SCHEMA_VERSION, type RuleItem, type ScryeData, type Transaction } from "../storage";

export const JSON_EXPORT_FORMAT = "scrye-export";
export const JSON_EXPORT_VERSION = 1;

const money = (value: Kurus | undefined) =>
  value === undefined ? undefined : formatMoneyText(value);

function mapValues<T, U>(record: Record<string, T>, fn: (v: T) => U): Record<string, U> {
  return Object.fromEntries(Object.entries(record).map(([k, v]) => [k, fn(v)]));
}

function exportException(e: RecurrenceException) {
  return { ...e, amount: money(e.amount) };
}

function exportItem(item: RuleItem) {
  return {
    ...item,
    amount: money(item.amount),
    rule: {
      ...item.rule,
      exceptions: item.rule.exceptions?.map(exportException),
    },
  };
}

function exportTransaction(tx: Transaction) {
  return { ...tx, amount: money(tx.amount) };
}

/**
 * Writes all data as JSON with two-space indentation, decimal strings for amounts,
 * and YYYY-MM-DD dates. Omits undefined fields.
 */
export function exportJson(data: ScryeData): string {
  const doc = {
    format: JSON_EXPORT_FORMAT,
    version: JSON_EXPORT_VERSION,
    schema: data.config.version || SCHEMA_VERSION,
    config: {
      ...data.config,
      variableBudget: money(data.config.variableBudget),
      budgets: data.config.budgets && mapValues(data.config.budgets, formatMoneyText),
    },
    accounts: data.accounts.map((a) => ({ ...a, openingBalance: money(a.openingBalance) })),
    items: data.items.map(exportItem),
    transactions: sortTransactions(data.transactions).map(exportTransaction),
  };
  return JSON.stringify(doc, null, 2) + "\n";
}

function sortTransactions(list: readonly Transaction[]): Transaction[] {
  return [...list].sort((a, b) =>
    a.date === b.date ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.date < b.date ? -1 : 1,
  );
}

// ---- Excel CSV ----

export const EXCEL_COLUMNS = [
  "Tarih",
  "Tür",
  "Tutar",
  "Hesap",
  "Kategori",
  "Kalem",
  "Açıklama",
  "Taksit",
] as const;

/** Formats "12500.50" as "12500,50" without digit grouping so Excel reads it as a number. */
export function excelMoney(kurus: Kurus): string {
  return formatMoneyText(kurus).replace(".", ",");
}

/** "2026-12-05" → "05.12.2026". */
export function excelDate(date: string): string {
  return `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`;
}

/**
 * Prefixes values starting with =, +, -, @, tab, or CR with an apostrophe to prevent formula
 * injection. Wraps values containing semicolons, quotes, or line breaks in double quotes.
 */
export function excelTextCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\r\n]|^\s|\s$/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * Writes a single CSV for Turkish Excel with a UTF-8 BOM, semicolons, CRLF, decimal commas,
 * and DD.MM.YYYY dates. Amounts are positive and the type column indicates direction.
 */
export function exportCsvForExcel(data: ScryeData): string {
  const accountNames = new Map(data.accounts.map((a) => [a.id, a.name]));
  const itemNames = new Map(data.items.map((i) => [i.id, i.name]));
  // Put the currency in the header so Excel keeps amount cells numeric.
  const columns = EXCEL_COLUMNS.map((name) =>
    name === "Tutar" && data.config.currency !== "TRY" ? `${name} (${data.config.currency})` : name,
  );
  const lines = [columns.join(";")];
  for (const tx of sortTransactions(data.transactions)) {
    const account = tx.accountId ? (accountNames.get(tx.accountId) ?? tx.accountId) : "";
    const item = tx.itemId ? (itemNames.get(tx.itemId) ?? tx.itemId) : "";
    lines.push(
      [
        excelDate(tx.date),
        tx.kind === "income" ? "Gelir" : "Gider",
        excelMoney(tx.amount),
        excelTextCell(account),
        excelTextCell(tx.category ?? ""),
        excelTextCell(item),
        excelTextCell(tx.note ?? ""),
        (tx.installments ?? 1) > 1 ? String(tx.installments) : "",
      ].join(";"),
    );
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
