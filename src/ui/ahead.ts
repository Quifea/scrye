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
import { addDays, diffDays, sumMoney, type Forecast, type IsoDate, type Kurus } from "@/core";
import type { ScryeData } from "@/storage";
import { balanceKnown, forecastDaysFor } from "./ledgerKpis";
import { currentBalance } from "./model";
import { periodAt, shiftPeriod, type Period } from "./periods";

export const AHEAD_MONTHS = 12;

export interface AheadMonth {
  /** Dönemin başladığı ay, "2026-12"; satıra tıklayınca bu ayın Defter'i açılır. */
  month: string;
  /** Dönemin ilk ve son günü (ikisi dahil). Ay başında (gün 1) takvim ayının kendisi. */
  start: IsoDate;
  end: IsoDate;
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

/**
 * Tablonun dönemleri: `startDay` gününden bir sonraki ayın aynı gününün bir öncesine (Lilith
 * 12-18: tabloda 15'i yeni döneme sayılır, 15 Ara – 14 Oca; gün iki kez sayılmaz). Gün 1
 * takvim ayıdır. Ayda o gün yoksa ayın son günü (31 → 28 Şubat). İlk dönem bugünü içerir.
 */
export function aheadPeriods(today: IsoDate, startDay = 1): Period[] {
  const spec = { kind: "monthly", day: startDay } as const;
  const first = periodAt(spec, today);
  // Aylık dönem takvimiyle aynı kural (`periods.ts`): bitiş sonraki dönemin bir önceki günü.
  return Array.from({ length: AHEAD_MONTHS }, (_, i) => shiftPeriod(spec, first, i));
}

/** 12 dönemi kapsayan tahmin için gün sayısı: bugünden son dönemin son gününe kadar. */
export function aheadHorizonDays(today: IsoDate, startDay = 1): number {
  const last = aheadPeriods(today, startDay).at(-1)!.end;
  return Math.max(forecastDaysFor(today.slice(0, 7), today), diffDays(today, last) + 1);
}

/**
 * Tahmin 12 ayın son gününe ulaşmıyorsa kısa tablo döner (yalnız tam kapsanan aylar);
 * çağıran `aheadHorizonDays` ile kurulmuş tahmin vermelidir.
 */
export function aheadMonths(
  data: ScryeData,
  forecast: Forecast,
  today: IsoDate,
  startDay = 1,
): AheadSummary {
  const months: AheadMonth[] = [];
  const periods = aheadPeriods(today, startDay);
  for (let i = 0; i < periods.length; i++) {
    const { start, end } = periods[i]!;
    const month = start.slice(0, 7);
    const days = forecast.days.filter((d) => d.date >= start && d.date <= end);
    const last = days.at(-1);
    if (!last || last.date !== end) break;

    const fIncome = sumMoney(days.map((d) => d.income));
    const fExpense = 0 - sumMoney(days.map((d) => d.expense + d.variable));
    let low = { date: days[0]!.date, balance: days[0]!.closing };
    for (const d of days) if (d.closing < low.balance) low = { date: d.date, balance: d.closing };

    let opening: Kurus | null;
    let income = fIncome;
    let expense = fExpense;
    if (i === 0) {
      const prevEnd = addDays(start, -1);
      opening = balanceKnown(data, prevEnd) ? currentBalance(data, prevEnd) : null;
      const done = data.transactions.filter((t) => t.date >= start && t.date <= today);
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
      start,
      end,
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
