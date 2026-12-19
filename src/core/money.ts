/**
 * Para: her tutar tam sayı kuruştur (1 TL = 100 kuruş).
 * Dosyada "12500.00" gibi metin olarak durur; okurken ve yazarken float kullanılmaz.
 */

/** Tam sayı kuruş. */
export type Kurus = number;

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

const MONEY_TEXT = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;

/** Tutarın güvenli bir tam sayı kuruş olduğunu doğrular. */
export function assertKurus(value: number, label = "tutar"): asserts value is Kurus {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`${label} tam sayı kuruş olmalı: ${String(value)}`);
  }
}

/**
 * Dosyadaki metni kuruşa çevirir: "12500.00" → 1250000, "-3.5" → -350, "7" → 700.
 * Binlik ayırıcı, virgül, boşluk ve üçüncü ondalık kabul edilmez (Türkçe yazım: parseMoneyLenient).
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

/** Türkçe yazım: binlik nokta isteğe bağlı, ondalık virgül zorunlu ("15.000,00", "15000,5"). */
const TR_COMMA_TEXT = /^(-)?(\d{1,3}(?:\.\d{3})+|\d+),(\d{1,2})$/;
/** Yalnız binlik noktalı tam sayı: "15.000", "1.234.567". */
const TR_GROUPED_TEXT = /^(-)?(\d{1,3}(?:\.\d{3})+)$/;

/**
 * Elle düzenlenen dosyadaki tutarı kuruşa çevirir. Kanonik biçimin ("15000.00") yanında Türkçe
 * yazımı da kabul eder: "15.000,00", "15000,00", "15.000".
 *
 * Belirsizlik kuralı (nokta binlik mi ondalık mı):
 * - Virgül varsa virgül ondalıktır, noktalar binlik ayırıcıdır ve 3'lü gruplar halinde olmalıdır.
 * - Virgül yoksa ve her noktadan sonra tam 3 hane geliyorsa ("1.500", "1.234.567") noktalar
 *   binliktir: "1.500" = 1500 TL. Kanonik biçim en çok 2 ondalık kabul ettiği için bu yazım
 *   eskiden zaten geçersizdi; yani hiçbir geçerli dosyanın anlamı değişmez.
 * - Aksi halde kanonik biçim geçerlidir: "1.50" ve "1.5" ondalıktır.
 * Karışık ya da düzensiz yazım ("1,500.00", "1.5000", "15.00,00", "1,234") reddedilir.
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

/** Kuruşu dosya metnine çevirir: 1250000 → "12500.00". */
export function formatMoneyText(kurus: Kurus): string {
  assertKurus(kurus);
  const negative = kurus < 0;
  const abs = String(Math.abs(kurus)).padStart(3, "0");
  const text = `${abs.slice(0, -2)}.${abs.slice(-2)}`;
  return negative ? `-${text}` : text;
}

const formatters = new Map<string, Intl.NumberFormat>();

/** Tutar ve simge aynı Intl ayarlarından gelir. */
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

/** Simge ve boşlukları bir kez al. Banka satırları da aynı simgeyi kullanır. */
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

/** Intl'e ondalık metin verildiği için büyük tutarlarda kuruş kaybolmaz. */
export function formatMoney(
  kurus: Kurus,
  currency = "TRY",
  locale = "tr-TR",
  digits: 0 | 2 = 2,
): string {
  const formatter = moneyFormatter(currency, locale, digits);
  // Intl.NumberFormat.format ondalık metni tam değer olarak kabul eder (ES2023).
  return formatter.format(formatMoneyText(kurus) as `${number}`);
}

/** Toplama; sonuç güvenli tam sayı aralığından çıkarsa hata verir. */
export function sumMoney(values: readonly Kurus[]): Kurus {
  let total = 0;
  for (const value of values) {
    assertKurus(value);
    total += value;
  }
  assertKurus(total, "toplam");
  return total;
}

/**
 * Toplamı n taksite böler. Her taksit eşit kuruştur; bölünemeyen kalan son taksite eklenir.
 * Taksitlerin toplamı her zaman toplama eşittir.
 */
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
