/**
 * Pano yardımcıları: ay için plan/gerçek karşılaştırması, ay tahmini, kategori dağılımı,
 * ufuk özeti ve Türkçe bulunma ekli tarih. React bilmez; testleri dashboard.test.ts.
 */
import {
  addMonths,
  endOfMonth,
  expand,
  splitInstallments,
  parseIsoDate,
  sumMoney,
  type Forecast,
  type IsoDate,
  type Kurus,
} from "@/core";
import type { ScryeData, Transaction } from "@/storage";
import { cardCycleOf, moneyShort, MONTHS, shiftMonth } from "./model";

/** Kesim/son ödeme günü olan kartların id'leri. */
function cardIds(data: ScryeData): Set<string> {
  return new Set(data.accounts.filter((a) => cardCycleOf(a)).map((a) => a.id));
}

const OTHER = "Diğer";

function monthRange(month: string): { first: IsoDate; last: IsoDate } {
  const first = `${month}-01`;
  return { first, last: endOfMonth(first) };
}

/** Ayda, bugüne kadar (dahil) gerçekleşmiş işlemler. */
function pastInMonth(data: ScryeData, month: string, today: IsoDate): Transaction[] {
  return data.transactions.filter((t) => t.date.startsWith(month) && t.date <= today);
}

/** Kalemlerin ayda parası hareket eden tüm tekrarları (istisnalar dahil), pozitif toplamlar. */
function plannedTotals(data: ScryeData, month: string): { income: Kurus; expense: Kurus } {
  const { first, last } = monthRange(month);
  const income: Kurus[] = [];
  const expense: Kurus[] = [];
  const cards = cardIds(data);
  for (const item of data.items) {
    // Karttaki iade kalemi nakit gelir değildir, ekstreden düşer.
    if (item.kind === "income" && item.accountId && cards.has(item.accountId)) continue;
    for (const occurrence of expand(item.rule, first, last)) {
      (item.kind === "income" ? income : expense).push(occurrence.amount ?? item.amount);
    }
  }
  return { income: sumMoney(income), expense: sumMoney(expense) };
}

/**
 * Karta bağlı gider kalemlerinin ayda günü gelmiş (bugün dahil), işlemle eşleşmemiş tekrarları.
 * Defter kuralı (ledger.ts `monthLedger`): kart kalemi günü gelince kendiliğinden çekilir ve
 * gerçekleşen sayılır; bugünden sonrakiler planlanandır.
 */
function cardItemOccurrences(
  data: ScryeData,
  month: string,
  today: IsoDate,
): { itemId: string; category: string | undefined; amount: Kurus; due: boolean }[] {
  const { first, last } = monthRange(month);
  const cards = cardIds(data);
  const settled = settledKeys(data);
  const out: { itemId: string; category: string | undefined; amount: Kurus; due: boolean }[] = [];
  for (const item of data.items) {
    if (item.kind !== "expense" || !item.accountId || !cards.has(item.accountId)) continue;
    for (const o of expand(item.rule, first, last)) {
      if (settled.has(`${item.id}|${o.nominal}`)) continue;
      out.push({
        itemId: item.id,
        category: item.category,
        amount: o.amount ?? item.amount,
        due: o.date <= today,
      });
    }
  }
  return out;
}

function settledKeys(data: ScryeData): Set<string> {
  return new Set(
    data.transactions.flatMap((t) => (t.itemId && t.planned ? [`${t.itemId}|${t.planned}`] : [])),
  );
}

function closingOf(forecast: Forecast, month: string): Kurus | null {
  return forecast.months.find((m) => m.month === month)?.closing ?? null;
}

// ---------- plan / gerçek ----------

export interface MonthPlanActual {
  /** "2026-12" */
  month: string;
  income: { planned: Kurus; actual: Kurus };
  /** Pozitif kuruş. */
  expense: { planned: Kurus; paid: Kurus };
  /** Pozitif kuruş. */
  variable: { budget: Kurus; spent: Kurus };
  /** Tahminde ayın kapanışı; ay tahminde yoksa null. */
  closing: Kurus | null;
}

/**
 * Ayın planı ve gerçekleşeni. Plan: ödenmiş olsun olmasın, parası o ay hareket eden tüm
 * tekrarlar (istisnalar motordaki gibi). Gerçek: ayda bugüne kadarki işlemler; kaleme bağlı
 * giderler "ödenen", bağsız giderler değişken harcama sayılır. Karta bağlı kalemin günü gelmiş
 * tekrarı işlem olmadan da ödenmiş sayılır (Defter'deki gibi kendiliğinden çekilir).
 */
export function monthPlanActual(
  data: ScryeData,
  forecast: Forecast,
  month: string,
  today: IsoDate,
): MonthPlanActual {
  const planned = plannedTotals(data, month);
  const past = pastInMonth(data, month, today);
  const amounts = (pred: (t: Transaction) => boolean) =>
    sumMoney(past.filter(pred).map((t) => t.amount));
  return {
    month,
    income: {
      planned: planned.income,
      actual: amounts(
        (t) => t.kind === "income" && !(t.accountId && cardIds(data).has(t.accountId)),
      ),
    },
    expense: {
      planned: planned.expense,
      paid: sumMoney([
        amounts((t) => t.kind === "expense" && !!t.itemId),
        ...cardItemOccurrences(data, month, today)
          .filter((o) => o.due)
          .map((o) => o.amount),
      ]),
    },
    variable: {
      budget: data.config.variableBudget ?? 0,
      spent: amounts((t) => t.kind === "expense" && !t.itemId && !t.installments),
    },
    closing: closingOf(forecast, month),
  };
}

// ---------- ay tahmini ----------

export interface MonthEstimate {
  month: string;
  /** Ayın gelir tekrarları (pozitif). */
  income: Kurus;
  /** Ayın gider tekrarları (pozitif). */
  fixedExpense: Kurus;
  /** Serbest harcama tahmini (pozitif). */
  variable: Kurus;
  variableSource: "average" | "budget" | "none";
  /** Ortalamaya giren ay sayısı ("average" değilse 0). */
  averageMonths: number;
  closing: Kurus | null;
}

const AVERAGE_MONTHS = 3;

/** Bugünün ayından önceki 3 tam ayın kaleme bağsız gider ortalaması; geçmiş yetmiyorsa null. */
function variableAverage(data: ScryeData, today: IsoDate): Kurus | null {
  const thisMonth = today.slice(0, 7);
  const since = `${shiftMonth(thisMonth, -AVERAGE_MONTHS)}-01`;
  if (!data.transactions.some((t) => t.date <= since)) return null;
  const totals: Kurus[] = [];
  for (let back = AVERAGE_MONTHS; back >= 1; back--) {
    const month = shiftMonth(thisMonth, -back);
    totals.push(
      sumMoney(
        data.transactions
          .filter(
            (t) => t.kind === "expense" && !t.itemId && !t.installments && t.date.startsWith(month),
          )
          .map((t) => t.amount),
      ),
    );
  }
  return Math.round(sumMoney(totals) / AVERAGE_MONTHS);
}

/**
 * Ayın tahmini: kural tekrarları artı serbest harcama tahmini. Serbest harcama, geçmiş
 * bugünün ayından önceki 3 tam ayı kapsıyorsa o ayların ortalaması, değilse bütçe.
 *
 * Kapanış yalnız tahmin ayın son gününe ulaşıyorsa verilir: motorun kapanışından ayın
 * bütçe payı çıkarılıp tahmin konur. Bu ayda (bugünün ayı) motor yalnız kalan bütçeyi
 * yaydığı için tahminden de bu ay harcanan düşülür. Düzeltme yalnız o ayın kendi payına
 * uygulanır; önceki ayların bütçe/tahmin farkı kapanışa taşınmaz.
 */
export function monthEstimate(
  data: ScryeData,
  forecast: Forecast,
  month: string,
  today: IsoDate,
): MonthEstimate {
  const planned = plannedTotals(data, month);
  const budget = data.config.variableBudget;
  const average = variableAverage(data, today);
  let variable: Kurus = 0;
  let variableSource: MonthEstimate["variableSource"] = "none";
  if (average !== null) {
    variable = average;
    variableSource = "average";
  } else if (budget) {
    variable = budget;
    variableSource = "budget";
  }

  let closing: Kurus | null = null;
  const fm = forecast.months.find((m) => m.month === month);
  const lastDay = forecast.days.at(-1)?.date;
  if (fm && lastDay !== undefined && lastDay >= monthRange(month).last) {
    let share = variable;
    if (month === today.slice(0, 7)) {
      const spent = sumMoney(
        pastInMonth(data, month, today)
          .filter((t) => t.kind === "expense" && !t.itemId)
          .map((t) => t.amount),
      );
      share = Math.max(0, variable - spent);
    }
    closing = fm.closing + (Math.abs(fm.variable) - share);
  }

  return {
    month,
    income: planned.income,
    fixedExpense: planned.expense,
    variable,
    variableSource,
    averageMonths: variableSource === "average" ? AVERAGE_MONTHS : 0,
    closing,
  };
}

// ---------- kategori ----------

export interface CategoryShare {
  category: string;
  /** Pozitif kuruş. */
  paid: Kurus;
  /** Pozitif kuruş. */
  planned: Kurus;
}

/**
 * Ayın giderleri kategoriye göre: ödenen (bugüne kadarki gider işlemleri) ve henüz
 * ödenmemiş planlı giderler (tahmindeki olaylar; bugüne yazılmış gecikmişler dahil,
 * değişken bütçe payı hariç). Karta bağlı kalemin günü gelmiş tekrarı ödenen sayılır (Defter
 * `monthLedger` ile aynı ayrım). Kategori adları büyük/küçük harf duyarsız birleşir.
 * `maxRows`'tan fazlası tek "Diğer" satırında toplanır.
 */
export function categoryBreakdown(
  data: ScryeData,
  forecast: Forecast,
  month: string,
  today: IsoDate,
  maxRows = 6,
): CategoryShare[] {
  const itemCategory = new Map(data.items.map((i) => [i.id, i.category]));
  const rows = new Map<string, CategoryShare>();
  const row = (name: string | undefined): CategoryShare => {
    const category = name?.trim() || OTHER;
    const key = category.toLocaleLowerCase("tr");
    let found = rows.get(key);
    if (!found) {
      found = { category, paid: 0, planned: 0 };
      rows.set(key, found);
    }
    return found;
  };

  // Harcama tarihine göre: işlem kendi ayında (taksitli alımda her taksit kendi ayında),
  // kart ekstresi ayrıca sayılmaz; karttaki kalemler tekrar gününde kendiliğinden çekilir.
  for (const t of data.transactions) {
    if (t.kind !== "expense") continue;
    const category = t.category ?? (t.itemId ? itemCategory.get(t.itemId) : undefined);
    const shares =
      t.installments && t.installments > 1
        ? splitInstallments(t.amount, t.installments)
        : [t.amount];
    shares.forEach((amount, i) => {
      const date = i === 0 ? t.date : addMonths(t.date, i);
      if (!date.startsWith(month)) return;
      if (date <= today) row(category).paid += amount;
      else row(category).planned += amount;
    });
  }
  for (const o of cardItemOccurrences(data, month, today)) {
    if (o.due) row(o.category).paid += o.amount;
    else row(o.category).planned += o.amount;
  }
  for (const day of forecast.days) {
    if (!day.date.startsWith(month)) continue;
    for (const event of day.events) {
      if (event.kind !== "expense" || event.card || event.itemId.startsWith("islem:")) continue;
      row(itemCategory.get(event.itemId)).planned += Math.abs(event.amount);
    }
  }

  const sorted = [...rows.values()]
    .filter((r) => r.paid + r.planned > 0)
    .sort((a, b) => b.paid + b.planned - (a.paid + a.planned));
  if (sorted.length <= maxRows) return sorted;

  const otherKey = OTHER.toLocaleLowerCase("tr");
  const existing = sorted.find((r) => r.category.toLocaleLowerCase("tr") === otherKey);
  const named = sorted.filter((r) => r !== existing);
  const keep = named.slice(0, Math.max(0, maxRows - 1));
  const folded = [...named.slice(keep.length), ...(existing ? [existing] : [])];
  return [
    ...keep,
    {
      category: existing?.category ?? OTHER,
      paid: sumMoney(folded.map((r) => r.paid)),
      planned: sumMoney(folded.map((r) => r.planned)),
    },
  ];
}

// ---------- ufuk ----------

export interface HorizonSummary {
  /** Penceredeki gün sayısı. */
  days: number;
  firstNegative: IsoDate | null;
  /** firstNegative'den sonra kapanışı yeniden ≥ 0 olan ilk gün. */
  recovery: IsoDate | null;
  /** Pencerede bakiyenin ayrı ayrı kaç kez sıfırın altına indiği. */
  negativeSpells: number;
  worst: { date: IsoDate; balance: Kurus };
}

/** Tahminin ilk `days` gününün özeti (kapanışlara göre). */
export function horizonSummary(forecast: Forecast, days: number): HorizonSummary {
  const window = forecast.days.slice(0, Math.max(0, days));
  let firstNegative: IsoDate | null = null;
  let recovery: IsoDate | null = null;
  let negativeSpells = 0;
  let negative = false;
  let worst = window[0]
    ? { date: window[0].date, balance: window[0].closing }
    : { date: forecast.today, balance: forecast.days[0]?.opening ?? 0 };
  for (const day of window) {
    if (day.closing < worst.balance) worst = { date: day.date, balance: day.closing };
    if (day.closing < 0) {
      if (!negative) negativeSpells++;
      negative = true;
      firstNegative ??= day.date;
    } else {
      if (negative && recovery === null) recovery = day.date;
      negative = false;
    }
  }
  return { days: window.length, firstNegative, recovery, negativeSpells, worst };
}

// ---------- metin ----------

const LOCATIVE = ["ta", "ta", "ta", "da", "ta", "da", "da", "ta", "de", "de", "ta", "ta"] as const;

/** "28 Aralık'ta", "1 Ocak'ta", "5 Nisan'da", "3 Eylül'de" (bulunma eki ay adına göre). */
export function dateLocative(date: IsoDate): string {
  const { month, day } = parseIsoDate(date);
  return `${day} ${MONTHS[month - 1]}'${LOCATIVE[month - 1]}`;
}

/** "Ocak'ta", "Nisan'da", "Eylül'de". `ym`: "2027-01". */
export function monthLocative(ym: string): string {
  const m = Number(ym.slice(5, 7));
  return `${MONTHS[m - 1]}'${LOCATIVE[m - 1]}`;
}

// ---------- ay kipi ----------

/** Açık ayın bugüne göre kipi: geçmiş ay gerçekleşen, gelecek ay planlanan dille anlatılır. */
export type MonthTense = "past" | "current" | "future";

export function monthTense(month: string, today: IsoDate): MonthTense {
  const current = today.slice(0, 7);
  return month < current ? "past" : month > current ? "future" : "current";
}

/** Cümle başı: bugünün ayında "Bu ay", başka ayda "Ocak'ta". */
export function monthPhrase(month: string, today: IsoDate): string {
  return monthTense(month, today) === "current" ? "Bu ay" : monthLocative(month);
}

/** Ay kartındaki gelir ve gider satırlarının notları, ayın kipine göre. */
export function planActualNotes(
  pa: MonthPlanActual,
  tense: MonthTense,
): { income: string; expense: string } {
  const { planned, actual } = pa.income;
  let income: string;
  if (planned === 0 && actual === 0) income = "planlı gelir yok";
  else if (tense === "future") income = "planlanan";
  else if (actual >= planned) income = "hepsi geldi";
  else if (actual === 0) income = tense === "past" ? "gelmedi" : "henüz gelmedi";
  else
    income = `${moneyShort(actual)} geldi, ${moneyShort(planned - actual)} ${tense === "past" ? "gelmedi" : "bekleniyor"}`;

  const { planned: due, paid } = pa.expense;
  const left = Math.max(0, due - paid);
  let expense: string;
  if (due === 0) expense = "planlı gider yok";
  else if (tense === "future") expense = "planlanan";
  else if (left === 0) expense = "hepsi ödendi";
  else
    expense = `${moneyShort(paid)} ödendi, ${moneyShort(left)} ${tense === "past" ? "ödenmedi" : "kaldı"}`;
  return { income, expense };
}
