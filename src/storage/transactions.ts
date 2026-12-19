/** Actual transactions are stored in monthly files at `islemler/YYYY/YYYY-MM.csv`. */
import { formatMoneyText, isValidIsoDate, monthKey } from "../core";
import { CsvError, formatCsv, parseCsv } from "./csv";
import { moneyFromText } from "./fieldparse";
import { IssueList } from "./issues";
import { ID_PATTERN, type Transaction } from "./schema";
import {
  KIND_VALUES,
  lookupValue,
  normalizeWord,
  PATHS,
  TRANSACTION_FIELDS,
  type Lang,
} from "./vocabulary";

type Field = keyof typeof TRANSACTION_FIELDS;
const FIELD_ORDER = Object.keys(TRANSACTION_FIELDS) as Field[];
const REQUIRED: Field[] = ["id", "date", "kind", "amount"];

/** Extracts the month from a transaction path, e.g. "2026-12" from "islemler/2026/2026-12.csv". */
export function monthFromPath(path: string): string | null {
  const match = /(?:^|\/)(\d{4})\/(\d{4})-(\d{2})\.csv$/.exec(path);
  if (!match || match[1] !== match[2]) return null;
  const month = Number(match[3]);
  return month >= 1 && month <= 12 ? `${match[2]}-${match[3]}` : null;
}

export function transactionsPath(month: string, lang: Lang): string {
  return `${PATHS.transactionsDir[lang]}/${month.slice(0, 4)}/${month}.csv`;
}

export interface DecodedTransactions {
  transactions: Transaction[];
  /** Original header, used to retain column names and unknown columns on rewrite. */
  header: string[];
  issues: IssueList;
}

export function decodeTransactions(text: string, file: string, lang: Lang): DecodedTransactions {
  const issues = new IssueList(file);
  const transactions: Transaction[] = [];
  const month = monthFromPath(file);
  if (!month) issues.error("Dosya yolu islemler/YYYY/YYYY-AA.csv biçiminde olmalı");

  let rows;
  try {
    rows = parseCsv(text);
  } catch (err) {
    if (err instanceof CsvError) {
      issues.error(err.message, err.line);
      return { transactions, header: [], issues };
    }
    throw err;
  }
  const [head, ...body] = rows;
  if (!head) return { transactions, header: [], issues };

  const header = head.cells.map((c) => c.trim());
  const columns = new Map<Field, number>();
  const extras: { name: string; index: number }[] = [];
  header.forEach((name, index) => {
    const word = normalizeWord(name);
    const field = FIELD_ORDER.find(
      (k) => TRANSACTION_FIELDS[k].tr === word || TRANSACTION_FIELDS[k].en === word,
    );
    if (!field) {
      if (name === "") issues.error(`${index + 1}. sütunun başlığı boş`, head.line);
      else {
        extras.push({ name, index });
        issues.warning(`Bilinmeyen sütun "${name}" korundu, uygulama kullanmıyor`, head.line);
      }
    } else if (columns.has(field)) {
      issues.error(`"${name}" sütunu iki kez var`, head.line);
    } else {
      columns.set(field, index);
    }
  });
  for (const field of REQUIRED) {
    if (!columns.has(field)) {
      issues.error(`"${TRANSACTION_FIELDS[field][lang]}" sütunu eksik`, head.line);
    }
  }
  if (issues.hasErrors) return { transactions, header, issues };

  const seen = new Set<string>();
  for (const row of body) {
    const line = row.line;
    if (row.cells.length !== header.length) {
      issues.error(`${header.length} sütun bekleniyordu, ${row.cells.length} var`, line);
      continue;
    }
    const cell = (field: Field) => {
      const index = columns.get(field);
      const value = index === undefined ? "" : row.cells[index]!.trim();
      return value === "" ? undefined : value;
    };
    const before = issues.items.length;
    const fail = (m: string) => issues.error(m, line);

    const id = cell("id");
    const date = cell("date");
    const kindText = cell("kind");
    const amountText = cell("amount");
    for (const field of REQUIRED) {
      if (!cell(field)) fail(`"${TRANSACTION_FIELDS[field][lang]}" boş`);
    }
    if (id && !ID_PATTERN.test(id)) fail(`id küçük harf, rakam, - ve _ olmalı: "${id}"`);
    else if (id && seen.has(id)) fail(`"${id}" id'si bu dosyada iki kez var`);
    if (date && !isValidIsoDate(date)) fail(`geçersiz tarih: "${date}" (YYYY-AA-GG)`);
    else if (date && month && monthKey(date) !== month) {
      fail(`${date} tarihli işlem ${month} dosyasında olamaz`);
    }
    const kind = kindText ? lookupValue(KIND_VALUES, kindText) : null;
    if (kindText && !kind) fail(`tür "${kindText}" tanınmadı; gelir ya da gider`);
    const amount = amountText
      ? moneyFromText(amountText, TRANSACTION_FIELDS.amount[lang], { positive: true }, fail)
      : undefined;
    const planned = cell("planned");
    if (planned && !isValidIsoDate(planned)) fail(`geçersiz planlanan tarih: "${planned}"`);
    const item = cell("item");
    if (planned && !item) fail(`planlanan tarih var ama kalem yok`);
    if (item && !planned) fail(`kalem "${item}" var ama planlanan tarih yok`);
    const installmentsText = cell("installments");
    let installments: number | undefined;
    if (installmentsText) {
      installments = /^\d{1,2}$/.test(installmentsText) ? Number(installmentsText) : NaN;
      if (!(installments >= 1 && installments <= 48)) {
        fail(`taksit 1 ile 48 arasında tam sayı olmalı: "${installmentsText}"`);
      }
    }

    if (issues.items.length > before) continue;
    const tx: Transaction = { id: id!, date: date!, kind: kind!, amount: amount! };
    const account = cell("account");
    if (account) tx.accountId = account;
    const category = cell("category");
    if (category) tx.category = category;
    if (item) tx.itemId = item;
    if (planned) tx.planned = planned;
    const note = cell("note");
    if (note) tx.note = note;
    if (installments !== undefined && installments > 1) tx.installments = installments;
    if (extras.length) {
      tx.extra = Object.fromEntries(extras.map((e) => [e.name, row.cells[e.index]!]));
    }
    seen.add(tx.id);
    transactions.push(tx);
  }
  return { transactions, header, issues };
}

/**
 * Writes a month of transactions sorted by date, then ID. When `previousHeader` is given,
 * preserves the original names of known columns and retains unknown columns.
 */
export function encodeTransactions(
  transactions: readonly Transaction[],
  lang: Lang,
  previousHeader: readonly string[] = [],
): string {
  const names = new Map<Field, string>();
  const extras: string[] = [];
  for (const name of previousHeader) {
    const word = normalizeWord(name);
    const field = FIELD_ORDER.find(
      (k) => TRANSACTION_FIELDS[k].tr === word || TRANSACTION_FIELDS[k].en === word,
    );
    if (field) names.set(field, name);
    else if (name) extras.push(name);
  }
  for (const tx of transactions) {
    for (const key of Object.keys(tx.extra ?? {})) if (!extras.includes(key)) extras.push(key);
  }
  // Write the installment column if it already exists or any transaction uses installments.
  const fields = FIELD_ORDER.filter(
    (f) =>
      f !== "installments" || names.has(f) || transactions.some((t) => (t.installments ?? 1) > 1),
  );
  const header = [...fields.map((f) => names.get(f) ?? TRANSACTION_FIELDS[f][lang]), ...extras];
  const sorted = [...transactions].sort((a, b) =>
    a.date === b.date ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.date < b.date ? -1 : 1,
  );
  const value: Record<Field, (tx: Transaction) => string> = {
    id: (tx) => tx.id,
    date: (tx) => tx.date,
    kind: (tx) => KIND_VALUES[tx.kind][lang],
    amount: (tx) => formatMoneyText(tx.amount),
    account: (tx) => tx.accountId ?? "",
    category: (tx) => tx.category ?? "",
    item: (tx) => tx.itemId ?? "",
    planned: (tx) => tx.planned ?? "",
    note: (tx) => tx.note ?? "",
    installments: (tx) => ((tx.installments ?? 1) > 1 ? String(tx.installments) : ""),
  };
  const rows = sorted.map((tx) => [
    ...fields.map((f) => value[f](tx)),
    ...extras.map((e) => tx.extra?.[e] ?? ""),
  ]);
  return formatCsv([header, ...rows]);
}
