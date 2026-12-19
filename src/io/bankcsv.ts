/**
 * Banka ekstresi (CSV) içe aktarma: ayırıcıyı ve başlık satırını bulur, sütunları tahmin eder,
 * satırları işlem taslağına çevirir, var olan işlemlerle tekrarı ayıklar ve id verir.
 *
 * Bankalar dosyanın başına hesap bilgisi koyar, Türkçe biçimli tutar ("1.234,56 TL") ve
 * Borç/Alacak sütunları kullanır; okuyucu bunlara karşı hoşgörülüdür. Tutar asla float olmaz.
 */
import {
  moneyAffixes,
  formatIsoDate,
  isValidIsoDate,
  MoneyError,
  parseMoney,
  type IsoDate,
} from "../core";
import type { Kurus } from "../core";
import { ID_PATTERN, normalizeWord, type Transaction } from "../storage";
import type { ItemKind } from "../core";

export type BankDelimiter = ";" | "," | "\t";
export type BankDateFormat = "DD.MM.YYYY" | "DD/MM/YYYY" | "YYYY-MM-DD" | "MM/DD/YYYY";
export type BankDecimal = "," | ".";

export interface BankSniff {
  delimiter: BankDelimiter;
  /** Dosyanın bütün (boş olmayan) satırları, hücreleri kırpılmamış. */
  rows: string[][];
  /** Başlık satırının `rows` içindeki sırası; öncesi bankanın açıklama satırlarıdır. */
  headerIndex: number;
  /** Başlık hücreleri, kırpılmış. */
  columns: string[];
}

export interface BankMapping {
  date: number;
  description?: number;
  /** İşaretli tutar: eksi gider, artı gelir. */
  amount?: number;
  /** Borç (çıkan) sütunu: gider. */
  debit?: number;
  /** Alacak (giren) sütunu: gelir. */
  credit?: number;
  dateFormat: BankDateFormat;
  decimal: BankDecimal;
}

export interface BankDraft {
  /** Dosyadaki satır sırası (1'den, `rows` içindeki sıra + 1). */
  row: number;
  date: IsoDate;
  kind: ItemKind;
  /** Pozitif kuruş. */
  amount: Kurus;
  note?: string;
  accountId?: string;
}

export interface BankRowError {
  row: number;
  message: string;
}

// ---- kodlama ----

export type BankTextEncoding = "utf-8" | "windows-1254" | "utf-16le" | "utf-16be";

/**
 * Banka dosyasının baytlarını metne çevirir. Türk bankaları ekstreyi çoğu zaman UTF-8 değil
 * Windows-1254 (ya da Türkçe harflerde aynı baytları kullanan ISO-8859-9) ile verir.
 * Sıra: UTF-16 BOM'u → UTF-8 BOM'u → katı UTF-8 → Windows-1254. BOM metne girmez.
 * Windows-1254 her baytı bir karaktere eşler; bu yüzden son çare olarak hiç hata vermez.
 */
export function decodeBankText(bytes: Uint8Array): { text: string; encoding: BankTextEncoding } {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: new TextDecoder("utf-16le").decode(bytes.subarray(2)), encoding: "utf-16le" };
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { text: new TextDecoder("utf-16be").decode(bytes.subarray(2)), encoding: "utf-16be" };
  }
  const body =
    bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
  try {
    // ignoreBOM: BOM'u yukarıda kendimiz attık; ikinci bir BOM varsa metinde kalsın.
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(body);
    return { text, encoding: "utf-8" };
  } catch {
    return { text: new TextDecoder("windows-1254").decode(body), encoding: "windows-1254" };
  }
}

// ---- CSV okuma ----

/** Hoşgörülü ayrıştırıcı: hücre ortasındaki tırnak düz karakter sayılır, kapanmamış tırnak dosya sonuna kadar sürer. */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const src = text.startsWith("\uFEFF") ? text.slice(1) : text;
  const rows: string[][] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let atCellStart = true;
  const endRow = () => {
    cells.push(cell);
    if (!(cells.length === 1 && cells[0]!.trim() === "")) rows.push(cells);
    cells = [];
    cell = "";
    atCellStart = true;
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === delimiter) {
      cells.push(cell);
      cell = "";
      atCellStart = true;
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
      endRow();
    } else if (ch === '"' && atCellStart) {
      quoted = true;
      atCellStart = false;
    } else {
      cell += ch;
      if (ch !== " ") atCellStart = false;
    }
  }
  if (cell !== "" || cells.length > 0) endRow();
  return rows;
}

const DELIMITERS: BankDelimiter[] = [";", "\t", ","];
/** Başlık en çok bu kadar satır aşağıda aranır. */
const HEADER_SEARCH_ROWS = 40;

/** Ayırıcıyı ve başlık satırını bulur. Başlık tanınmazsa en çok sütunlu ilk satır başlık sayılır. */
export function sniffBankCsv(text: string): BankSniff {
  let best: { sniff: BankSniff; score: number } | null = null;
  for (const delimiter of DELIMITERS) {
    const rows = parseDelimited(text, delimiter);
    if (rows.length === 0) continue;
    const limit = Math.min(rows.length, HEADER_SEARCH_ROWS);
    let headerIndex = -1;
    for (let i = 0; i < limit; i++) {
      const cols = rows[i]!.map((c) => c.trim());
      if (cols.length < 2) continue;
      const m = matchColumns(cols);
      if (
        m.date !== undefined &&
        (m.amount !== undefined || m.debit !== undefined || m.credit !== undefined)
      ) {
        headerIndex = i;
        break;
      }
    }
    const recognized = headerIndex >= 0;
    if (!recognized) {
      let widest = 0;
      for (let i = 0; i < limit; i++) {
        if (rows[i]!.length > rows[widest]!.length) widest = i;
      }
      headerIndex = widest;
    }
    const width = rows[headerIndex]!.length;
    if (width < 2) continue;
    // Başlıktan sonraki satırların kaçı aynı genişlikte: tutarlılık puanı.
    const body = rows.slice(headerIndex + 1, headerIndex + 51);
    const consistent = body.filter((r) => r.length === width).length;
    const score = (recognized ? 1_000_000 : 0) + consistent * 100 + width;
    if (!best || score > best.score) {
      best = {
        score,
        sniff: { delimiter, rows, headerIndex, columns: rows[headerIndex]!.map((c) => c.trim()) },
      };
    }
  }
  if (!best) {
    const rows = parseDelimited(text, ";");
    return { delimiter: ";", rows, headerIndex: 0, columns: (rows[0] ?? []).map((c) => c.trim()) };
  }
  return best.sniff;
}

// ---- sütun tahmini ----

const has = (word: string, keys: readonly string[]) => keys.some((k) => word.includes(k));

const DATE_KEYS = ["tarih", "date"];
const DATE_AVOID = ["valor", "value"];
const DESCRIPTION_KEYS = [
  "aciklama",
  "description",
  "detay",
  "details",
  "memo",
  "narrative",
  "payee",
  "islem_adi",
  "islem_turu",
];
const DEBIT_KEYS = ["borc", "debit", "withdrawal", "cikan", "giden", "money_out", "paid_out"];
const CREDIT_KEYS = ["alacak", "credit", "deposit", "giren", "gelen", "money_in", "paid_in"];
const AMOUNT_KEYS = ["tutar", "amount", "miktar", "meblag"];
const IGNORE_KEYS = ["bakiye", "balance"];

function matchColumns(columns: readonly string[]): Partial<BankMapping> {
  const words = columns.map((c) => normalizeWord(c));
  const find = (keys: readonly string[], avoid: readonly string[] = [], taken: number[] = []) => {
    const index = words.findIndex(
      (w, i) => w !== "" && !taken.includes(i) && has(w, keys) && !has(w, avoid),
    );
    return index < 0 ? undefined : index;
  };
  let date = find(DATE_KEYS, DATE_AVOID);
  if (date === undefined) date = find(DATE_KEYS);
  const taken = date === undefined ? [] : [date];
  const debit = find(DEBIT_KEYS, IGNORE_KEYS, taken);
  const credit = find(CREDIT_KEYS, IGNORE_KEYS, taken);
  const both = debit !== undefined && credit !== undefined && debit !== credit;
  let amount = both ? undefined : find(AMOUNT_KEYS, IGNORE_KEYS, taken);
  // Tek "Borç/Alacak" sütunu işaretli tutar gibi okunur.
  if (amount === undefined && debit !== undefined && debit === credit) amount = debit;
  let description = find(DESCRIPTION_KEYS, [], taken);
  if (description === undefined) {
    const index = words.findIndex((w) => w === "islem" || w === "transaction");
    if (index >= 0) description = index;
  }
  return {
    date,
    description,
    amount,
    debit: both ? debit : undefined,
    credit: both ? credit : undefined,
  };
}

const DATE_PATTERNS: { format: BankDateFormat; re: RegExp }[] = [
  { format: "YYYY-MM-DD", re: /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/ },
  { format: "DD.MM.YYYY", re: /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s.*)?$/ },
  { format: "DD/MM/YYYY", re: /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s.*)?$/ },
];

function guessDateFormat(values: readonly string[]): BankDateFormat {
  const samples = values.map((v) => v.trim()).filter((v) => v !== "");
  for (const { format, re } of DATE_PATTERNS) {
    const matches = samples.map((s) => re.exec(s)).filter((m) => m !== null);
    if (matches.length === 0) continue;
    if (format !== "DD/MM/YYYY") return format;
    // Eğik çizgide gün/ay sırası: 12'den büyük parça hangi taraftaysa o gündür.
    if (matches.some((m) => Number(m[1]) > 12)) return "DD/MM/YYYY";
    if (matches.some((m) => Number(m[2]) > 12)) return "MM/DD/YYYY";
    return "DD/MM/YYYY";
  }
  return "DD.MM.YYYY";
}

function guessDecimal(values: readonly string[], english: boolean): BankDecimal {
  let comma = 0;
  let dot = 0;
  for (const raw of values) {
    const v = raw.replace(/[^\d.,]/g, "");
    const lastComma = v.lastIndexOf(",");
    const lastDot = v.lastIndexOf(".");
    if (lastComma >= 0 && lastDot >= 0) {
      if (lastComma > lastDot) comma++;
      else dot++;
      continue;
    }
    const sep = lastComma >= 0 ? "," : lastDot >= 0 ? "." : null;
    if (!sep) continue;
    const tail = v.length - v.lastIndexOf(sep) - 1;
    // Ayırıcıdan sonra 3 rakam binlik de olabilir; karar vermez.
    if (tail === 1 || tail === 2) {
      if (sep === ",") comma++;
      else dot++;
    }
  }
  if (comma !== dot) return comma > dot ? "," : ".";
  return english ? "." : ",";
}

/**
 * Başlıklardan sütunları tahmin eder (Türkçe/İngilizce). `sample` verilirse (başlıktan sonraki
 * satırlar) tarih biçimi ve ondalık ayırıcı da örneklerden çıkarılır. Tarih sütunu bulunamazsa
 * `date` -1 olur; arayüz kullanıcıya seçtirir.
 */
export function guessMapping(
  columns: readonly string[],
  sample: readonly (readonly string[])[] = [],
): BankMapping {
  const m = matchColumns(columns);
  const date = m.date ?? -1;
  const english = columns.some((c) => /^[A-Za-z ]+$/.test(c) && has(normalizeWord(c), ["date"]));
  const rows = sample.slice(0, 50);
  const dateValues = date >= 0 ? rows.map((r) => r[date] ?? "") : [];
  const moneyIndexes = [m.amount, m.debit, m.credit].filter((i) => i !== undefined);
  const moneyValues = rows.flatMap((r) => moneyIndexes.map((i) => r[i] ?? ""));
  const mapping: BankMapping = {
    date,
    dateFormat: guessDateFormat(dateValues),
    decimal: guessDecimal(moneyValues, english),
  };
  if (m.description !== undefined) mapping.description = m.description;
  if (m.amount !== undefined) mapping.amount = m.amount;
  if (m.debit !== undefined) mapping.debit = m.debit;
  if (m.credit !== undefined) mapping.credit = m.credit;
  return mapping;
}

// ---- değer çevirme ----

/** Banka tarihini ISO'ya çevirir; sondaki saat bilgisi atılır. Geçersizse null. */
export function parseBankDate(text: string, format: BankDateFormat): IsoDate | null {
  const v = text.trim();
  let match: RegExpExecArray | null;
  let y: string, mo: string, d: string;
  if (format === "YYYY-MM-DD") {
    match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/.exec(v);
    if (!match) return null;
    [, y, mo, d] = match as unknown as [string, string, string, string];
  } else {
    const sep = format === "DD.MM.YYYY" ? "\\." : "/";
    match = new RegExp(`^(\\d{1,2})${sep}(\\d{1,2})${sep}(\\d{4})(?:\\s.*)?$`).exec(v);
    if (!match) return null;
    const [, a, b, year] = match as unknown as [string, string, string, string];
    y = year;
    [d, mo] = format === "MM/DD/YYYY" ? [b, a] : [a, b];
  }
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1) return null;
  const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  if (!isValidIsoDate(iso)) return null;
  return formatIsoDate({ year, month, day });
}

const CURRENCY = /(?:TRY|TL|USD|EUR|GBP|[₺$€£])/gi;

function groupedPattern(decimal: BankDecimal): RegExp[] {
  const t = decimal === "," ? "\\." : ",";
  const dsep = decimal === "," ? "," : "\\.";
  return [
    new RegExp(`^\\d{1,3}(?:${t}\\d{3})+(?:${dsep}\\d{1,2})?$`),
    new RegExp(`^\\d+(?:${dsep}\\d{1,2})?$`),
  ];
}

function toCanonical(digits: string, decimal: BankDecimal): string | null {
  const [grouped, plain] = groupedPattern(decimal) as [RegExp, RegExp];
  if (!grouped.test(digits) && !plain.test(digits)) return null;
  const thousands = decimal === "," ? "." : ",";
  return digits.split(thousands).join("").replace(decimal, ".");
}

/**
 * Banka tutarını işaretli kuruşa çevirir: "1.234,56", "-1.234,56", "1,234.56", "1.234,56 TL",
 * "(1.234,56)", "+50". Boş hücre → null. Biçim tanınmazsa MoneyError.
 * Verilen ondalık ayırıcıya uymayan değer (ör. ',' beklenirken "12.50") öbür biçimle denenir.
 */
export function parseBankAmount(
  text: string,
  decimal: BankDecimal,
  currency?: string,
): Kurus | null {
  let v = text;
  if (currency) {
    v = v.toUpperCase().replaceAll(currency, "");
    for (const locale of ["tr-TR", "en-GB"]) {
      const { symbol } = moneyAffixes(currency, locale);
      v = v.replaceAll(symbol.toUpperCase(), "");
    }
  }
  v = v.replace(CURRENCY, "").replace(/[\s\u00a0\u202f']/g, "");
  if (v === "" || v === "-") return null;
  let negative = false;
  if (/^\(.*\)$/.test(v)) {
    negative = true;
    v = v.slice(1, -1);
  }
  if (v.startsWith("-") || v.startsWith("+")) {
    negative = negative || v.startsWith("-");
    v = v.slice(1);
  } else if (v.endsWith("-")) {
    negative = true;
    v = v.slice(0, -1);
  }
  const other: BankDecimal = decimal === "," ? "." : ",";
  const canonical = toCanonical(v, decimal) ?? toCanonical(v, other);
  if (canonical === null) throw new MoneyError(`Tutar tanınmadı: "${text.trim()}"`);
  const value = parseMoney(canonical);
  return negative ? -value : value;
}

/** Açıklamadaki fazla boşlukları teke indirir. */
function cleanNote(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Başlıktan sonraki satırları taslağa çevirir. Tarih hücresi boş satırlar (ara toplam, dip not) sessizce atlanır. */
export function parseBankRows(
  sniff: BankSniff,
  mapping: BankMapping,
  opts: { accountId?: string; currency?: string } = {},
): { drafts: BankDraft[]; errors: BankRowError[] } {
  const drafts: BankDraft[] = [];
  const errors: BankRowError[] = [];
  if (mapping.date < 0) {
    errors.push({ row: sniff.headerIndex + 1, message: "Tarih sütunu seçilmedi" });
    return { drafts, errors };
  }
  const hasAmount = mapping.amount !== undefined;
  const hasSplit = mapping.debit !== undefined || mapping.credit !== undefined;
  if (!hasAmount && !hasSplit) {
    errors.push({
      row: sniff.headerIndex + 1,
      message: "Tutar ya da Borç/Alacak sütunu seçilmedi",
    });
    return { drafts, errors };
  }
  for (let i = sniff.headerIndex + 1; i < sniff.rows.length; i++) {
    const cells = sniff.rows[i]!;
    const row = i + 1;
    const cell = (index: number | undefined) =>
      index === undefined ? "" : (cells[index] ?? "").trim();
    const dateText = cell(mapping.date);
    if (dateText === "") continue;
    const date = parseBankDate(dateText, mapping.dateFormat);
    if (!date) {
      errors.push({ row, message: `Tarih tanınmadı: "${dateText}" (${mapping.dateFormat})` });
      continue;
    }
    let signed: Kurus | null;
    try {
      if (hasAmount) {
        signed = parseBankAmount(cell(mapping.amount), mapping.decimal, opts.currency);
      } else {
        const debit = parseBankAmount(cell(mapping.debit), mapping.decimal, opts.currency);
        const credit = parseBankAmount(cell(mapping.credit), mapping.decimal, opts.currency);
        const d = debit === null ? 0 : Math.abs(debit);
        const c = credit === null ? 0 : Math.abs(credit);
        if (d !== 0 && c !== 0) {
          errors.push({ row, message: "Hem borç hem alacak dolu; hangisi olduğu belli değil" });
          continue;
        }
        signed = d !== 0 ? -d : c !== 0 ? c : debit === null && credit === null ? null : 0;
      }
    } catch (err) {
      if (err instanceof MoneyError) {
        errors.push({ row, message: err.message });
        continue;
      }
      throw err;
    }
    if (signed === null) {
      errors.push({ row, message: "Tutar boş" });
      continue;
    }
    if (signed === 0) {
      errors.push({ row, message: "Tutar sıfır; işlem olarak alınmadı" });
      continue;
    }
    const draft: BankDraft = {
      row,
      date,
      kind: signed < 0 ? "expense" : "income",
      amount: Math.abs(signed),
    };
    const note = cleanNote(cell(mapping.description));
    if (note) draft.note = note;
    if (opts.accountId) draft.accountId = opts.accountId;
    drafts.push(draft);
  }
  return { drafts, errors };
}

// ---- tekrar ayıklama ----

/** Açıklama karşılaştırması: Türkçe küçük harf, boşluklar teke. */
export function normalizeNote(note: string | undefined): string {
  return (note ?? "").toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();
}

function fingerprint(t: { date: string; kind: ItemKind; amount: Kurus; note?: string }): string {
  return `${t.date}|${t.kind}|${t.amount}|${normalizeNote(t.note)}`;
}

/**
 * Var olan işlemlerle eşleşen taslakları ayırır. Parmak izi: tarih + tür + tutar + açıklama
 * (hesap dahil değil). Çoklu küme mantığı: dosyada aynı izli N satır, var olanlarda M işlem
 * varsa ilk M'si tekrar, kalan N−M'si yeni sayılır (aynı gün iki aynı kahve kaybolmaz).
 */
export function dedupe(
  drafts: readonly BankDraft[],
  existing: readonly Transaction[],
): { fresh: BankDraft[]; duplicates: BankDraft[] } {
  const remaining = new Map<string, number>();
  for (const tx of existing) {
    const key = fingerprint(tx);
    remaining.set(key, (remaining.get(key) ?? 0) + 1);
  }
  const fresh: BankDraft[] = [];
  const duplicates: BankDraft[] = [];
  for (const draft of drafts) {
    const key = fingerprint(draft);
    const left = remaining.get(key) ?? 0;
    if (left > 0) {
      remaining.set(key, left - 1);
      duplicates.push(draft);
    } else fresh.push(draft);
  }
  return { fresh, duplicates };
}

// ---- id ----

/** Banka içe aktarımı id'si: `b-YYYYAAGG-xxxx` (xxxx: 4 haneli base36). */
export function newBankTransactionId(
  date: IsoDate,
  taken: ReadonlySet<string>,
  random: () => number = Math.random,
): string {
  const day = date.replaceAll("-", "");
  for (let attempt = 0; attempt < 100_000; attempt++) {
    const tail = Math.floor(random() * 36 ** 4)
      .toString(36)
      .padStart(4, "0");
    const id = `b-${day}-${tail}`;
    if (!taken.has(id) && ID_PATTERN.test(id)) return id;
  }
  throw new Error(`${date} için boş id bulunamadı`);
}

/** Taslakları id'li işleme çevirir; verilen id'lerle ve birbirleriyle çakışmaz. */
export function assignIds(
  drafts: readonly (BankDraft & { category?: string })[],
  takenIds: Iterable<string>,
  random: () => number = Math.random,
): Transaction[] {
  const taken = new Set(takenIds);
  return drafts.map((d) => {
    const id = newBankTransactionId(d.date, taken, random);
    taken.add(id);
    const tx: Transaction = { id, date: d.date, kind: d.kind, amount: d.amount };
    if (d.accountId) tx.accountId = d.accountId;
    if (d.note) tx.note = d.note;
    if (d.category) tx.category = d.category;
    return tx;
  });
}
