/**
 * Pano yardımcıları: ay için plan/gerçek karşılaştırması, ay tahmini, kategori dağılımı,
 * ufuk özeti ve dile göre "… günü/ayında" metni (Türkçede bulunma eki). React bilmez; testleri dashboard.test.ts.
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
import { getLang, t, type Lang } from "@/i18n";
import { cardCycleOf, moneyShort, shiftMonth } from "./model";

/** Kesim/son ödeme günü olan kartların id'leri. */
function cardIds(data: ScryeData): Set<string> {
  return new Set(data.accounts.filter((a) => cardCycleOf(a)).map((a) => a.id));
}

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
  /**
   * Tahminin aya başladığı bakiye: gelecek ayda önceki ayın kapanışı, bu ayda bugünkü bakiye.
   * Ay tahminde yoksa null. `opening + income − fixedExpense − variableShare = closing`.
   */
  opening: Kurus | null;
  /**
   * Ayın gelirleri (pozitif). Ay tahmindeyse tahmindeki gelir olayları: önceden işaretlenmiş
   * (parası zaten bakiyede olan) tekrarlar girmez. Ay tahminde yoksa kalem tekrarları.
   */
  income: Kurus;
  /**
   * Ayın giderleri (pozitif). Ay tahmindeyse tahmindeki gider olayları: kalemler, o ay son
   * ödemesi gelen kart ekstreleri, ileri tarihli işlemler; önceden işaretlenmiş tekrarlar girmez.
   * Ay tahminde yoksa kalem tekrarları.
   */
  fixedExpense: Kurus;
  /** Serbest harcamanın aylık tahmini (pozitif). */
  variable: Kurus;
  /** Tahmin penceresine düşen serbest harcama payı: bu ayda ayın kalanı, sonra `variable`. */
  variableShare: Kurus;
  variableSource: "average" | "budget" | "none";
  /** Ortalamaya giren ay sayısı ("average" değilse 0). */
  averageMonths: number;
  /**
   * Ayın tekrarlarından aydan önceki bir tarihle işaretlenmiş olanlar (pozitif). Parası önceki
   * ayda hareket etmiş sayılır; bu ayın gelir/gider satırlarına girmez.
   */
  prepaid: { income: Kurus; expense: Kurus };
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
 * Ayın tekrarlarından, ödemesi aydan önceki bir tarihle kaydedilmiş olanlar (erken işaretleme).
 * Tekrarın ayı parasının hareket ettiği gündür (istisnalar dahil).
 */
export function prepaidInMonth(data: ScryeData, month: string): { income: Kurus; expense: Kurus } {
  const { first, last } = monthRange(month);
  const paidOn = new Map<string, IsoDate>();
  for (const t of data.transactions) {
    if (t.itemId && t.planned) paidOn.set(`${t.itemId}|${t.planned}`, t.date);
  }
  const income: Kurus[] = [];
  const expense: Kurus[] = [];
  for (const item of data.items) {
    for (const o of expand(item.rule, first, last)) {
      const date = paidOn.get(`${item.id}|${o.nominal}`);
      if (date === undefined || date >= first) continue;
      (item.kind === "income" ? income : expense).push(o.amount ?? item.amount);
    }
  }
  return { income: sumMoney(income), expense: sumMoney(expense) };
}

/**
 * Ayın tahmini, tahminin nakit akışıyla aynı hesap: devreden bakiye + gelir − giderler −
 * serbest harcama = ay sonu. Serbest harcama, geçmiş bugünün ayından önceki 3 tam ayı
 * kapsıyorsa o ayların ortalaması, değilse bütçe; bu ayda (bugünün ayı) bu ay harcanan düşülür.
 *
 * Gelir ve giderler tahmindeki olaylardır; kalem tekrarlarının ham toplamı değil. Fark iki
 * yerden doğar: önceden işaretlenmiş tekrarın parası zaten devreden bakiyededir (`prepaid`),
 * karttaki kalem de kendi gününde değil ekstrenin son ödeme gününde bakiyeden düşer.
 *
 * Tahmin ayın son gününe ulaşmıyorsa ya da ay tahminden önceyse bakiye satırları boştur;
 * gelir ve gider kalem tekrarlarından gelir.
 */
export function monthEstimate(
  data: ScryeData,
  forecast: Forecast,
  month: string,
  today: IsoDate,
): MonthEstimate {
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
  let variableShare = variable;
  if (month === today.slice(0, 7)) {
    const spent = sumMoney(
      pastInMonth(data, month, today)
        .filter((t) => t.kind === "expense" && !t.itemId)
        .map((t) => t.amount),
    );
    variableShare = Math.max(0, variable - spent);
  }

  const base = {
    month,
    variable,
    variableShare,
    variableSource,
    averageMonths: variableSource === "average" ? AVERAGE_MONTHS : 0,
    prepaid: prepaidInMonth(data, month),
  };

  const days = forecast.days.filter((d) => d.date.startsWith(month));
  const lastDay = forecast.days.at(-1)?.date;
  if (days.length === 0 || lastDay === undefined || lastDay < monthRange(month).last) {
    const planned = plannedTotals(data, month);
    return {
      ...base,
      opening: null,
      income: planned.income,
      fixedExpense: planned.expense,
      closing: null,
    };
  }
  const opening = days[0]!.opening;
  const income = sumMoney(days.map((d) => d.income));
  const fixedExpense = 0 - sumMoney(days.map((d) => d.expense));
  return {
    ...base,
    opening,
    income,
    fixedExpense,
    closing: opening + income - fixedExpense - variableShare,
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
  lang: Lang = getLang(),
): CategoryShare[] {
  const OTHER = t(lang).categories.other;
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

  // Veride "Diğer" ya da "Other" adlı kategori varsa toplama satırı onunla birleşir.
  const otherKeys = new Set(
    [OTHER, t("tr").categories.other, t("en").categories.other].map((o) =>
      o.toLocaleLowerCase("tr"),
    ),
  );
  const existing = sorted.find((r) => otherKeys.has(r.category.toLocaleLowerCase("tr")));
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

/** "28 Aralık'ta", "1 Ocak'ta", "5 Nisan'da" (en: "on 28 December"). */
export function dateLocative(date: IsoDate, lang: Lang = getLang()): string {
  const { month, day } = parseIsoDate(date);
  return t(lang).date.on(day, month);
}

/** "Ocak'ta", "Nisan'da", "Eylül'de" (en: "in January"). `ym`: "2027-01". */
export function monthLocative(ym: string, lang: Lang = getLang()): string {
  return t(lang).date.inMonth(Number(ym.slice(5, 7)));
}

// ---------- ay kipi ----------

/** Açık ayın bugüne göre kipi: geçmiş ay gerçekleşen, gelecek ay planlanan dille anlatılır. */
export type MonthTense = "past" | "current" | "future";

export function monthTense(month: string, today: IsoDate): MonthTense {
  const current = today.slice(0, 7);
  return month < current ? "past" : month > current ? "future" : "current";
}

/** Cümle başı: bugünün ayında "Bu ay", başka ayda "Ocak'ta" (en: "This month", "In January"). */
export function monthPhrase(month: string, today: IsoDate, lang: Lang = getLang()): string {
  const d = t(lang).date;
  return monthTense(month, today) === "current"
    ? d.thisMonth
    : d.inMonthStart(Number(month.slice(5, 7)));
}

/** Ay kartındaki gelir ve gider satırlarının notları, ayın kipine göre. */
export function planActualNotes(
  pa: MonthPlanActual,
  tense: MonthTense,
  lang: Lang = getLang(),
): { income: string; expense: string } {
  const n = t(lang).dash.notes;
  const short = (k: Kurus) => moneyShort(k, lang);
  const past = tense === "past";
  const { planned, actual } = pa.income;
  let income: string;
  if (planned === 0 && actual === 0) income = n.noIncome;
  else if (tense === "future") income = n.planned;
  else if (actual >= planned) income = n.allIn;
  else if (actual === 0) income = past ? n.notIn : n.notYetIn;
  else income = n.partIn(short(actual), short(planned - actual), past);

  const { planned: due, paid } = pa.expense;
  const left = Math.max(0, due - paid);
  let expense: string;
  if (due === 0) expense = n.noExpense;
  else if (tense === "future") expense = n.planned;
  else if (left === 0) expense = n.allPaid;
  else expense = n.partPaid(short(paid), short(left), past);
  return { income, expense };
}
