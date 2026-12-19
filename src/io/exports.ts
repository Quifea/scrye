/**
 * Dışa aktarma: tek JSON belgesi (başka araçlara aktarmak için) ve Türkçe Excel için CSV.
 * Tutarlar hiçbir zaman float olmaz: JSON'da "12500.00" metni, Excel CSV'sinde "12500,00".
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
 * Bütün veriyi tek JSON belgesine yazar (2 boşluk girintili). Tutarlar ondalık metindir
 * ("12500.00"); tarihler "YYYY-AA-GG". `undefined` alanlar yazılmaz.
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

/** "12500.50" → "12500,50"; binlik ayırıcı yok (Excel sayı olarak tanısın). */
export function excelMoney(kurus: Kurus): string {
  return formatMoneyText(kurus).replace(".", ",");
}

/** "2026-12-05" → "05.12.2026". */
export function excelDate(date: string): string {
  return `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`;
}

/**
 * Metin hücresi: formül enjeksiyonuna karşı = + - @ sekme ve CR ile başlayan değere tek tırnak
 * eklenir; `;`, tırnak ya da satır sonu varsa çift tırnakla sarılır.
 */
export function excelTextCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\r\n]|^\s|\s$/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * Tüm işlemleri tek sayfada, Türkçe Excel'in doğrudan açacağı biçimde yazar:
 * UTF-8 BOM, `;` ayırıcı, CRLF, ondalık virgül, GG.AA.YYYY. Tutar pozitif; yön "Tür" sütununda.
 */
export function exportCsvForExcel(data: ScryeData): string {
  const accountNames = new Map(data.accounts.map((a) => [a.id, a.name]));
  const itemNames = new Map(data.items.map((i) => [i.id, i.name]));
  // Eski TRY başlığını koru. Birimi başlığa ekleyince tutar hücreleri sayısal kalır.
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
