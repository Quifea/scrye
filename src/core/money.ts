/**
 * Amounts use integer minor units (TRY 1 = 100 minor units).
 * Files store decimal strings such as "12500.00" without floating-point conversion.
 */

/** Integer minor units. */
export type Kurus = number;

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

const MONEY_TEXT = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;

/** Verifies that the amount is a safe integer in minor units. */
export function assertKurus(value: number, label = "tutar"): asserts value is Kurus {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`${label} tam sayı kuruş olmalı: ${String(value)}`);
  }
}

/**
 * Parses file amounts into minor units, e.g. "12500.00" to 1250000 and "-3.5" to -350.
 * Rejects grouping, commas, spaces, and more than two decimals. See parseMoneyLenient for Turkish.
 */
export function parseMoney(text: string): Kurus {
  const match = MONEY_TEXT.exec(text.trim());
  if (!match) {
    throw new MoneyError(`Geçersiz tutar: "${text}" (beklenen biçim: 12500.00)`);
  }
  const [, sign, whole = "", frac = ""] = match;
  const digits = whole.replace(/^0+(?=\d)/, "") + frac.padEnd(2, "0");
  const value = Number(digits);
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`Tutar çok büyük: "${text}"`);
  }
  return sign && value !== 0 ? -value : value;
}

/** Turkish formats use a decimal comma and optional grouping dots ("15.000,00", "15000,5"). */
const TR_COMMA_TEXT = /^(-)?(\d{1,3}(?:\.\d{3})+|\d+),(\d{1,2})$/;
/** Integer with dot grouping and no decimal fraction ("15.000", "1.234.567"). */
const TR_GROUPED_TEXT = /^(-)?(\d{1,3}(?:\.\d{3})+)$/;

/**
 * Parses canonical and Turkish amounts in hand-edited files.
 *
 * With a comma, the comma marks the decimal and dots group digits in threes. Without a comma,
 * dots are grouping separators if each is followed by exactly three digits. Otherwise, use
 * canonical decimal syntax with up to two decimal places. Reject mixed or irregular formats.
 */
export function parseMoneyLenient(text: string): Kurus {
  const t = text.trim();
  const comma = TR_COMMA_TEXT.exec(t);
  if (comma) {
    const [, sign = "", whole = "", frac = ""] = comma;
    return parseMoney(`${sign}${whole.replace(/\./g, "")}.${frac}`);
  }
  const grouped = TR_GROUPED_TEXT.exec(t);
  if (grouped) {
    const [, sign = "", whole = ""] = grouped;
    return parseMoney(`${sign}${whole.replace(/\./g, "")}`);
  }
  return parseMoney(t);
}

/** Formats minor units for storage: 1250000 becomes "12500.00". */
export function formatMoneyText(kurus: Kurus): string {
  assertKurus(kurus);
  const negative = kurus < 0;
  const abs = String(Math.abs(kurus)).padStart(3, "0");
  const text = `${abs.slice(0, -2)}.${abs.slice(-2)}`;
  return negative ? `-${text}` : text;
}

const formatters = new Map<string, Intl.NumberFormat>();

/** Formats the amount and symbol with the same Intl settings. */
function moneyFormatter(currency: string, locale: string, digits: 0 | 2 = 2): Intl.NumberFormat {
  const key = `${locale}|${currency}|${digits}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    formatters.set(key, formatter);
  }
  return formatter;
}

/** Reads the currency symbol and spacing once for reuse in bank rows. */
const affixes = new Map<string, { prefix: string; suffix: string; symbol: string }>();
export function moneyAffixes(currency: string, locale: string) {
  const key = locale + "|" + currency;
  const cached = affixes.get(key);
  if (cached) return cached;
  const parts = moneyFormatter(currency, locale, 0).formatToParts(1);
  const symbol = parts.find((p) => p.type === "currency")?.value ?? currency;
  const index = parts.findIndex((p) => p.type === "integer");
  const result = {
    prefix: parts
      .slice(0, index)
      .map((p) => p.value)
      .join(""),
    suffix: parts
      .slice(index + 1)
      .map((p) => p.value)
      .join(""),
    symbol,
  };
  affixes.set(key, result);
  return result;
}

/** Passes decimal text to Intl to preserve minor units in large amounts. */
export function formatMoney(
  kurus: Kurus,
  currency = "TRY",
  locale = "tr-TR",
  digits: 0 | 2 = 2,
): string {
  const formatter = moneyFormatter(currency, locale, digits);
  // Intl.NumberFormat.format accepts exact decimal strings (ES2023).
  return formatter.format(formatMoneyText(kurus) as `${number}`);
}

/** Sums amounts and throws if the result exceeds the safe integer range. */
export function sumMoney(values: readonly Kurus[]): Kurus {
  let total = 0;
  for (const value of values) {
    assertKurus(value);
    total += value;
  }
  assertKurus(total, "toplam");
  return total;
}

/** Splits the total into equal integer installments and adds any remainder to the last one. */
export function splitInstallments(total: Kurus, count: number): Kurus[] {
  assertKurus(total, "toplam");
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new MoneyError(`Taksit sayısı pozitif tam sayı olmalı: ${String(count)}`);
  }
  const base = Math.trunc(total / count);
  const parts: Kurus[] = Array.from({ length: count }, () => base);
  parts[count - 1] = total - base * (count - 1);
  return parts;
}
