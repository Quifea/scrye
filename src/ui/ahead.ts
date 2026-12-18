/**
 * Önümüzdeki 12 ay (Faz 12): bu ay ve sonraki 11 ayın gelir, gider, net ve ay sonu bakiyesi.
 * "Aylarım artıda mı ekside mi?" sorusunun tek bakışta cevabı. Yeni para hesabı yapmaz:
 * sayılar tahminden (`buildForecast`) ve bugünkü bakiyeden (`currentBalance`) gelir, böylece
 * Takvim'in gün sonu bakiyesi ve Defter'in "ay sonu" kartıyla aynıdır.
 *
 * Kararlar:
 *   - Gider nakit etkisidir: planlı giderler, son ödemesi o aya düşen kart ekstreleri ve serbest
 *     harcama payı. Böylece her satırda `açılış + gelir − gider = ay sonu` tutar ve satırlar
 *     birbirine zincirlenir (bir ayın ay sonu, sonrakinin açılışı).
 *   - Bu ay: ayın başından bugüne gerçekleşen + bugünden ay sonuna tahmin. Gerçekleşen gider,
 *     bakiye farkından bulunur (kart harcamasının ekstre gününe ertelenen kısmı dahil doğru kalır).
 *     Ayın açılışı bilinmiyorsa (hesaplar bu ay açıldıysa) gerçekleşen gider işlem toplamıdır.
 *   - En düşük gün: ay sonu artıda olsa da ay içinde eksiye düşülüyorsa uyarı için.
 * React bilmez; testleri ahead.test.ts.
 */
import { addDays, endOfMonth, sumMoney, type Forecast, type IsoDate, type Kurus } from "@/core";
import type { ScryeData } from "@/storage";
import { balanceKnown, forecastDaysFor } from "./ledgerKpis";
import { currentBalance, shiftMonth } from "./model";

export const AHEAD_MONTHS = 12;

export interface AheadMonth {
  /** "2026-12" */
  month: string;
  current: boolean;
  /** Ayın açılış bakiyesi (önceki ayın son günü); bu ayın açılışı bilinmiyorsa null. */
  opening: Kurus | null;
  /** Pozitif kuruş. */
  income: Kurus;
  /** Pozitif kuruş; nakit etkisi (planlı + kart ekstresi + serbest harcama payı). */
  expense: Kurus;
  /** income − expense. */
  net: Kurus;
  closing: Kurus;
  /** Ayın en düşük gün sonu bakiyesi (bu ayda bugünden itibaren). */
  low: { date: IsoDate; balance: Kurus };
}

export interface AheadSummary {
  months: AheadMonth[];
  /** Ay sonu eksi olan ilk ay; yoksa null. */
  firstNegativeMonth: string | null;
  /** Ay içinde eksiye düşülen ilk gün (ay sonu artıda olsa da); yoksa null. */
  firstNegativeDay: IsoDate | null;
  /** 12 ayın toplamı. */
  totals: { income: Kurus; expense: Kurus; net: Kurus };
}

/** 12 ayı kapsayan tahmin için gün sayısı: bugünden 11 ay sonrasının son gününe kadar. */
export function aheadHorizonDays(today: IsoDate): number {
  return forecastDaysFor(shiftMonth(today.slice(0, 7), AHEAD_MONTHS - 1), today);
}

/**
 * Tahmin 12 ayın son gününe ulaşmıyorsa kısa tablo döner (yalnız tam kapsanan aylar);
 * çağıran `aheadHorizonDays` ile kurulmuş tahmin vermelidir.
 */
export function aheadMonths(data: ScryeData, forecast: Forecast, today: IsoDate): AheadSummary {
  const thisMonth = today.slice(0, 7);
  const byMonth = new Map<string, Forecast["days"]>();
  for (const day of forecast.days) {
    const key = day.date.slice(0, 7);
    let list = byMonth.get(key);
    if (!list) byMonth.set(key, (list = []));
    list.push(day);
  }

  const months: AheadMonth[] = [];
  for (let i = 0; i < AHEAD_MONTHS; i++) {
    const month = shiftMonth(thisMonth, i);
    const days = byMonth.get(month) ?? [];
    const last = days.at(-1);
    if (!last || last.date !== endOfMonth(`${month}-01`)) break;

    const fIncome = sumMoney(days.map((d) => d.income));
    const fExpense = 0 - sumMoney(days.map((d) => d.expense + d.variable));
    let low = { date: days[0]!.date, balance: days[0]!.closing };
    for (const d of days) if (d.closing < low.balance) low = { date: d.date, balance: d.closing };

    let opening: Kurus | null;
    let income = fIncome;
    let expense = fExpense;
    if (i === 0) {
      const prevEnd = addDays(`${month}-01`, -1);
      opening = balanceKnown(data, prevEnd) ? currentBalance(data, prevEnd) : null;
      const done = data.transactions.filter((t) => t.date.startsWith(month) && t.date <= today);
      const doneIncome = sumMoney(done.filter((t) => t.kind === "income").map((t) => t.amount));
      const doneExpense =
        opening === null
          ? sumMoney(done.filter((t) => t.kind === "expense").map((t) => t.amount))
          : opening + doneIncome - currentBalance(data, today);
      income += doneIncome;
      expense += doneExpense;
    } else {
      opening = days[0]!.opening;
    }
    months.push({
      month,
      current: i === 0,
      opening,
      income,
      expense,
      net: income - expense,
      closing: last.closing,
      low,
    });
  }

  const firstNegativeMonth = months.find((m) => m.closing < 0)?.month ?? null;
  const firstNegativeDay = months.some((m) => m.low.balance < 0) ? forecast.firstNegativeDay : null;
  const income = sumMoney(months.map((m) => m.income));
  const expense = sumMoney(months.map((m) => m.expense));
  return {
    months,
    firstNegativeMonth,
    firstNegativeDay,
    totals: { income, expense, net: income - expense },
  };
}
