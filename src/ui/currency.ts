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

// The shell selects the active folder on each render. Setup supplies the selection explicitly.
let current = "TRY";
export function setCurrency(code: string): void {
  current = code;
}

export function getCurrency(): string {
  return current;
}

/** Places the Turkish lira symbol after the amount and uses Intl for other currencies. */
const lira = moneyAffixes("TRY", localeOf("tr")).symbol;
const turkishLira = { prefix: "", suffix: " " + lira, symbol: lira };

export function currencyAffixes(code = current, lang: Lang = getLang()) {
  return lang === "tr" && code === "TRY" ? turkishLira : moneyAffixes(code, localeOf(lang));
}

/** Formats without masking for file output and fixed amount limits. */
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
