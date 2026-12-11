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
 * Binlik ayırıcı, virgül, boşluk ve üçüncü ondalık kabul edilmez.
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

/** Kuruşu dosya metnine çevirir: 1250000 → "12500.00". */
export function formatMoneyText(kurus: Kurus): string {
  assertKurus(kurus);
  const negative = kurus < 0;
  const abs = String(Math.abs(kurus)).padStart(3, "0");
  const text = `${abs.slice(0, -2)}.${abs.slice(-2)}`;
  return negative ? `-${text}` : text;
}

const formatters = new Map<string, Intl.NumberFormat>();

/**
 * Ekranda gösterim: 1250000 → "₺12.500,00" (tr-TR). Intl'e metin verildiği için
 * float yuvarlaması olmaz.
 */
export function formatMoney(kurus: Kurus, currency = "TRY", locale = "tr-TR"): string {
  const key = `${locale}|${currency}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    formatters.set(key, formatter);
  }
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
