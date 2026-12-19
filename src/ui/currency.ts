import { formatMoney, moneyAffixes, type Kurus } from "@/core";
import { getLang, localeOf, type Lang } from "@/i18n";

export const CURRENCIES = [
  "TRY",
  "USD",
  "EUR",
  "GBP",
  "CHF",
  "CAD",
  "AUD",
  "PLN",
  "SEK",
  "NOK",
  "DKK",
] as const;

export function onboardingCurrency(lang: Lang): string {
  return lang === "tr" ? "TRY" : "USD";
}

// Kabuk her çizimde etkin klasörü seçer. Kurulumda henüz klasör olmadığı için seçim açıkça verilir.
let current = "TRY";
export function setCurrency(code: string): void {
  current = code;
}

export function getCurrency(): string {
  return current;
}

/** Scrye Türkçe lirada simgeyi sonda gösterir. Diğer biçimler doğrudan Intl'den gelir. */
const lira = moneyAffixes("TRY", localeOf("tr")).symbol;
const turkishLira = { prefix: "", suffix: " " + lira, symbol: lira };

export function currencyAffixes(code = current, lang: Lang = getLang()) {
  return lang === "tr" && code === "TRY" ? turkishLira : moneyAffixes(code, localeOf(lang));
}

/** Maskeleme uygulanmaz. Dosya çıktıları ve sabit tutar sınırı için de kullanılır. */
export function formatAmount(
  value: Kurus,
  code = current,
  lang: Lang = getLang(),
  digits: 0 | 2 = 2,
): string {
  const text = formatMoney(value, code, localeOf(lang), digits);
  if (lang === "tr" && code === "TRY") return text.replace(lira, "").trim() + turkishLira.suffix;
  return text;
}

export function currencySymbol(code = current, lang: Lang = getLang()): string {
  return currencyAffixes(code, lang).symbol;
}

export function numberFlowAffixes(value: number) {
  const { prefix, suffix } = currencyAffixes();
  return { prefix: (value < 0 ? "−" : "") + prefix, suffix };
}

export function hiddenAmount(code = current, lang: Lang = getLang()): string {
  const { prefix, suffix } = currencyAffixes(code, lang);
  return prefix + "••••" + suffix;
}
