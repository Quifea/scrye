/**
 * Defter'in üst kartları (KPI): bakiye, gelir, gider ve harcanan/gelir oranı. Yeni para hesabı
 * yapmaz; sayılar `ledger.ts` `monthLedger`, `model.ts` `currentBalance` ve tahminden
 * (`buildForecast`) gelir. React bilmez; testleri ledgerKpis.test.ts.
 *
 * Kararlar:
 *   - Bu ay: gelir ve gider şu ana kadar gerçekleşen; "kalan" hâlâ bekleyen planlı tutar. Bakiye
 *     bugünkü bakiye, altında tahminin ay sonu kapanışı (Takvim'deki "ay sonu" ile aynı sayı).
 *   - Kapanmış ay: gelir ve gider gerçekleşen; "kalan" ödenmemiş (işaretlenmemiş) planlı tutar.
 *     Bakiye ayın son günündeki bakiye, altında ayın açılışı (önceki ayın son günü). Hesabın
 *     açılış bakiyesi yalnız açılış tarihinden itibaren sayılır; o gün hiçbir hesap açılmamışsa
 *     bakiye bilinmez (null, bkz. `balanceKnown`).
 *   - Gelecek ay: gelir ve gider planlanan (ay toplamı). Bakiye tahminin ay sonu, altında ay
 *     başı; ay tahmin penceresinde değilse ikisi de null.
 *   - Oran: gider / gelir, tam sayı yüzde (yarım yukarı); gelir 0 ise null.
 */
import { addDays, diffDays, endOfMonth, type Forecast, type IsoDate, type Kurus } from "@/core";
import type { ScryeData } from "@/storage";
import { monthTense, type MonthTense } from "./dashboard";
import type { MonthLedger } from "./ledger";
import { currentBalance, openedBy } from "./model";

export interface MonthKpis {
  tense: MonthTense;
  /** Pozitif kuruş. */
  income: Kurus;
  /** Bu ayda bekleyen, kapanmış ayda ödenmemiş planlı gelir; gelecek ayda 0. */
  incomeRest: Kurus;
  expense: Kurus;
  expenseRest: Kurus;
  /** income − expense (işaretli). */
  net: Kurus;
  /** Harcanan / gelir, tam sayı yüzde; gelir 0 ise null. */
  ratio: number | null;
}

/** Tam sayı yüzde, yarım yukarı; payda 0 ise null. Kayan nokta yok. */
export function percentOf(part: Kurus, whole: Kurus): number | null {
  if (whole <= 0) return null;
  return Math.floor((part * 200 + whole) / (whole * 2));
}

export function monthKpis(ledger: MonthLedger, month: string, today: IsoDate): MonthKpis {
  const tense = monthTense(month, today);
  const { income, expense } = ledger.totals;
  const future = tense === "future";
  const inc = future ? income.expected : income.actual;
  const exp = future ? expense.expected : expense.actual;
  return {
    tense,
    income: inc,
    incomeRest: future ? 0 : income.pending,
    expense: exp,
    expenseRest: future ? 0 : expense.pending,
    net: inc - exp,
    ratio: percentOf(exp, inc),
  };
}

export interface BalanceKpi {
  tense: MonthTense;
  /** Bu ay: bugünkü bakiye; kapanmış ay: ay sonu bakiyesi; gelecek ay: tahmini ay sonu. */
  main: Kurus | null;
  /** Bu ay: tahmini ay sonu; kapanmış ve gelecek ay: ay başı (açılış). */
  sub: Kurus | null;
  /** Bu ayda ay sonuna kalan gün (bugün hariç); diğer kiplerde 0. */
  daysLeft: number;
}

/**
 * O günün bakiyesi biliniyor mu: açılış bakiyesi yazılı bir hesap o güne kadar açılmışsa.
 * Hesaplar açılmadan önceki bir ayın bakiyesi "–" gösterilir; 0 ya da yalnız o tarihten önceki
 * birkaç kaydın toplamı yanıltır. Hiçbir hesapta açılış bakiyesi yoksa (bakiye yalnız işlemlerden)
 * o güne kadar bir işlem olması yeter.
 */
export function balanceKnown(data: ScryeData, date: IsoDate): boolean {
  const opened = data.accounts.filter((a) => a.openingBalance !== undefined);
  if (opened.length > 0) return opened.some((a) => openedBy(a, date));
  return data.transactions.some((t) => t.date <= date);
}

/** Ayın son gününü de kapsayan tahmin için gereken gün sayısı (en az `min`). */
export function forecastDaysFor(month: string, today: IsoDate, min = 120): number {
  const last = endOfMonth(`${month}-01`);
  return Math.max(min, last > today ? diffDays(today, last) + 1 : 0);
}

/** Ayın tahmindeki kapanışı; ayın son günü tahmin penceresinde değilse null. */
function closingOf(forecast: Forecast | null, month: string): Kurus | null {
  const last = endOfMonth(`${month}-01`);
  const day = forecast?.days.find((d) => d.date === last);
  return day ? day.closing : null;
}

export function balanceKpi(
  data: ScryeData,
  forecast: Forecast | null,
  month: string,
  today: IsoDate,
): BalanceKpi {
  const tense = monthTense(month, today);
  const first = `${month}-01`;
  if (tense === "past") {
    const on = (date: IsoDate) => (balanceKnown(data, date) ? currentBalance(data, date) : null);
    return { tense, main: on(endOfMonth(first)), sub: on(addDays(first, -1)), daysLeft: 0 };
  }
  if (tense === "current") {
    return {
      tense,
      main: currentBalance(data, today),
      sub: closingOf(forecast, month),
      daysLeft: diffDays(today, endOfMonth(first)),
    };
  }
  const opening = forecast?.days.find((d) => d.date === first)?.opening ?? null;
  return { tense, main: closingOf(forecast, month), sub: opening, daysLeft: 0 };
}
