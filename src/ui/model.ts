/**
 * Arayüzün saf yardımcıları: bakiye, tahmin girdisi, takvim ızgarası, kimlik üretimi,
 * dile göre tarih ve tutar metinleri. React bilmez; testleri model.test.ts. Metin üreten
 * fonksiyonlar `lang` alır; verilmezse o anki arayüz dili (bkz. src/i18n).
 */
import {
  addDays,
  addMonths,
  debtDueFrom,
  splitInstallments,
  daysInMonth,
  forecast,
  formatMoney,
  nextOccurrences,
  parseMoney,
  parseIsoDate,
  sumMoney,
  weekday,
  type CardCharge,
  type CardCycle,
  type Forecast,
  type ForecastCard,
  type ForecastEvent,
  type IsoDate,
  type Kurus,
  type Occurrence,
  type RecurrenceRule,
  type SettledRef,
  type PlannedItem,
  type Weekday,
} from "@/core";
import { getLang, localeOf, t, t as dictOf, type Lang } from "@/i18n";
import {
  ID_PATTERN,
  type Account,
  type ItemGroup,
  type ScryeData,
  type Transaction,
} from "@/storage";

/** Ay adı, 1 = ocak. */
export function monthName(month: number, lang: Lang = getLang()): string {
  return t(lang).date.months[month - 1] ?? "";
}

/** Hafta günü adı (1 = pazartesi): kısa "Pzt", uzun "pazartesi". */
export function weekdayName(w: Weekday, form: "short" | "long", lang: Lang = getLang()): string {
  const d = t(lang).date;
  return (form === "short" ? d.weekdaysShort : d.weekdaysLong)[w - 1] ?? "";
}

/** Hazır kategori listesi, verilen dilde. */
export function defaultCategories(lang: Lang = getLang()): string[] {
  return [...t(lang).categories.defaults];
}

// ---------- metin ----------

/** "14 Aralık" */
export function dayMonth(date: IsoDate, lang: Lang = getLang()): string {
  const { month, day } = parseIsoDate(date);
  return t(lang).date.dayMonth(day, month);
}

/** Dar yerler için kısa gün-ay: "10 Aralık" (en: "10 Dec"). */
export function dayMonthShort(date: IsoDate, lang: Lang = getLang()): string {
  const { month, day } = parseIsoDate(date);
  return t(lang).date.dayMonthShort(day, month);
}

/** "14 Aralık 2026, pazartesi" */
export function fullDate(date: IsoDate, lang: Lang = getLang()): string {
  return `${dayMonth(date, lang)} ${date.slice(0, 4)}, ${weekdayName(weekday(date), "long", lang)}`;
}

/** "14 Aralık, pazartesi" */
export function dayMonthWeekday(date: IsoDate, lang: Lang = getLang()): string {
  return `${dayMonth(date, lang)}, ${weekdayName(weekday(date), "long", lang)}`;
}

/** "14 Aralık 2026" */
export function dayMonthYear(date: IsoDate, lang: Lang = getLang()): string {
  return `${dayMonth(date, lang)} ${parseIsoDate(date).year}`;
}

/** "Aralık 2026" */
export function monthTitle(ym: string, lang: Lang = getLang()): string {
  const [y, m] = ym.split("-").map(Number);
  return t(lang).date.monthYear(m ?? 1, y ?? 0);
}

/** Kuruşu "1.392,35" (tr) ya da "1,392.35" (en) biçimine çevirir; float kullanılmaz. */
function groupKurus(abs: Kurus, decimals: boolean, lang: Lang): string {
  const [group, point] = lang === "en" ? [",", "."] : [".", ","];
  // Kuruşsuz yazımda en yakın liraya yuvarlanır (19,99 → 20).
  const lira = decimals ? Math.trunc(abs / 100) : Math.round(abs / 100);
  const grouped = String(lira).replace(/\B(?=(\d{3})+(?!\d))/g, group);
  return decimals ? `${grouped}${point}${String(abs % 100).padStart(2, "0")}` : grouped;
}

/** Simgeyi dile göre koyar: "1.392 ₺" (tr), "₺1,392" (en). */
function withLira(text: string, lang: Lang): string {
  return lang === "en" ? `₺${text}` : `${text} ₺`;
}

// ---------- gizlilik ----------

/**
 * Gizlilik modu: açıkken ekrandaki tutarlar "•••• ₺" olur (bulanıklaştırmak yerine hiç
 * yazılmaz; ekran görüntüsünden geri okunamaz). Kabuk her çizimde ayarlar.
 */
let amountsAreHidden = false;
export const HIDDEN_AMOUNT = "•••• ₺";
export function setAmountsHidden(hidden: boolean): void {
  amountsAreHidden = hidden;
}
export function amountsHidden(): boolean {
  return amountsAreHidden;
}

/**
 * Tam tutar, almanak biçiminde "1.392,35 ₺" (en: "₺1,392.35"); eksi işareti gerçek eksi (−).
 * `signed` ise artıya + konur. TRY dışındaki para birimi Intl ile yazılır.
 */
export function money(
  kurus: Kurus,
  opts: { signed?: boolean; currency?: string; lang?: Lang } = {},
): string {
  if (amountsAreHidden) return HIDDEN_AMOUNT;
  const lang = opts.lang ?? getLang();
  const currency = opts.currency ?? "TRY";
  const abs = Math.abs(kurus);
  const text =
    currency === "TRY"
      ? withLira(groupKurus(abs, true, lang), lang)
      : formatMoney(abs, currency, localeOf(lang));
  if (kurus < 0) return `−${text}`;
  return opts.signed && kurus > 0 ? `+${text}` : text;
}

/** Takvim hücresi için kuruşsuz kısa tutar: "17.522 ₺", "−85 ₺" (en: "₺17,522", "−₺85"). */
export function moneyShort(kurus: Kurus, lang: Lang = getLang()): string {
  if (amountsAreHidden) return HIDDEN_AMOUNT;
  const text = withLira(groupKurus(Math.abs(kurus), false, lang), lang);
  // Yuvarlanınca 0 olan küçük eksiye "−0 ₺" yazılmaz.
  return kurus <= -50 ? `−${text}` : text;
}

/** Simgesiz, işaretsiz kısa tutar: "17.522" (en: "17,522"). Gizlilikte "••••". */
export function moneyBare(kurus: Kurus, lang: Lang = getLang()): string {
  if (amountsAreHidden) return "••••";
  return groupKurus(Math.abs(kurus), false, lang);
}

/** İngilizce yazım: binlik virgül isteğe bağlı, ondalık nokta ("1,234.56", "1234.56"). */
const EN_GROUPED = /^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/;

/**
 * Kullanıcının yazdığı tutarı parseMoney biçimine çevirir.
 * tr: "12.500,50" ya da "12500.50" → "12500.50". en: "12,500.50" ya da "12500.50" → "12500.50";
 * en'de virgül yalnız 3'lü binlik ayırıcıdır, başka yerde virgül geçersiz kalır.
 */
export function normalizeAmount(text: string, lang: Lang = getLang()): string {
  const t = text.replace(/[\s₺]/g, "");
  if (lang === "en") return EN_GROUPED.test(t) ? t.replace(/,/g, "") : t;
  if (t.includes(",")) return t.replace(/\./g, "").replace(",", ".");
  // Yalnız nokta varsa: tek nokta ve sonrasında 1-2 hane ise ondalık, değilse binlik ayırıcı.
  return /^\d+\.\d{1,2}$/.test(t) ? t : t.replace(/\./g, "");
}

/** Elle girilebilen en büyük tutar: 999.999.999,99 ₺ (yazım hatasıyla trilyonları önler). */
export const MAX_AMOUNT: Kurus = 99_999_999_999;

/** Kullanıcının yazdığı tutar → pozitif kuruş; geçersiz, sıfır ya da çok büyükse null. */
export function parseAmount(text: string, lang: Lang = getLang()): Kurus | null {
  try {
    const k = parseMoney(normalizeAmount(text, lang));
    return k > 0 && k <= MAX_AMOUNT ? k : null;
  } catch {
    return null;
  }
}

/** Kuruşu giriş kutusu için yazar: 125050 → "1250,50" (en: "1250.50"), 100000 → "1000". */
export function amountInput(kurus: Kurus, lang: Lang = getLang()): string {
  const abs = Math.abs(kurus);
  const frac = abs % 100;
  const point = lang === "en" ? "." : ",";
  return frac
    ? `${Math.trunc(abs / 100)}${point}${String(frac).padStart(2, "0")}`
    : String(abs / 100);
}

/** Ayın günü: "1'i", "20'si" (en: "1st", "20th"). */
export function daySuffix(n: number, lang: Lang = getLang()): string {
  return t(lang).date.daySuffix(n);
}

/** Kuralın tek cümlelik özeti: "Her ayın 1'i", "Her pazartesi ve perşembe". */
export function describeRule(rule: RecurrenceRule, lang: Lang = getLang()): string {
  const r = t(lang).rule;
  const every = rule.interval && rule.interval > 1 ? rule.interval : 1;
  const start = parseIsoDate(rule.start);
  let text: string;
  switch (rule.freq) {
    case "once":
      return r.once(dayMonthYear(rule.start, lang));
    case "weekly": {
      const days = (rule.weekdays ?? [weekday(rule.start)]).map((d) =>
        weekdayName(d, "long", lang),
      );
      text = r.weekly(every, days);
      break;
    }
    case "monthly": {
      text = r.monthly(every, (rule.monthDays ?? [start.day]).map(r.monthDay));
      break;
    }
    case "yearly":
      text = r.yearly(dayMonth(rule.start, lang));
      break;
  }
  if (rule.count) text += r.times(rule.count);
  else if (rule.end) text += r.until(dayMonthYear(rule.end, lang));
  return text;
}

// ---------- hesap ----------

/** Kesim ve son ödeme günü yazılmış kartın döngüsü; eksikse kart sıradan hesap gibi davranır. */
export function cardCycleOf(account: Account): CardCycle | undefined {
  return account.type === "card" && account.statementDay && account.dueDay
    ? { statementDay: account.statementDay, dueDay: account.dueDay }
    : undefined;
}

/** "15" → 15; ayın günü değilse (1–31 dışı, sayı değil) undefined. */
export function parseMonthDay(text: string): number | undefined {
  const n = /^\d{1,2}$/.test(text.trim()) ? Number(text.trim()) : NaN;
  return n >= 1 && n <= 31 ? n : undefined;
}

export type CardDaysEdit =
  { kind: "same" } | { kind: "invalid" } | { kind: "save"; account: Account };

/**
 * Kart satırındaki kesim ve son ödeme günü kutularının birlikte sonucu. İki gün tek hesapta
 * değerlendirilir; böylece ikisi birden değişince araya yarım bir durum yazılmaz. Boş kutu
 * günü siler.
 */
export function cardDaysEdit(account: Account, statement: string, due: string): CardDaysEdit {
  const s = parseMonthDay(statement);
  const d = parseMonthDay(due);
  if ((statement.trim() && !s) || (due.trim() && !d)) return { kind: "invalid" };
  if (s === account.statementDay && d === account.dueDay) return { kind: "same" };
  const next: Account = { ...account };
  if (s) next.statementDay = s;
  else delete next.statementDay;
  if (d) next.dueDay = d;
  else delete next.dueDay;
  return { kind: "save", account: next };
}

function chargeOf(t: Transaction): CardCharge {
  const charge: CardCharge = {
    id: t.id,
    name: t.note || t.category || dictOf().ledger.cardCharge,
    date: t.date,
    amount: t.amount,
    kind: t.kind,
  };
  if (t.installments && t.installments > 1) charge.installments = t.installments;
  return charge;
}

/**
 * Döngüsü olan kartlar ve kart işlemleri; `extra` senaryo harcaması içindir. `upTo` verilirse
 * yalnız o tarihe kadarki işlemler (bakiye hesabı); verilmezse ileri tarihliler de (tahmin).
 */
export function forecastCards(
  data: ScryeData,
  upTo?: IsoDate,
  extra: readonly { accountId: string; charge: CardCharge }[] = [],
): ForecastCard[] {
  return data.accounts.flatMap((a) => {
    const cycle = cardCycleOf(a);
    if (!cycle) return [];
    const charges = [
      ...data.transactions
        .filter((t) => t.accountId === a.id && (upTo === undefined || t.date <= upTo))
        .map(chargeOf),
      ...extra.filter((e) => e.accountId === a.id).map((e) => e.charge),
    ];
    return [{ accountId: a.id, name: a.name, cycle, charges }];
  });
}

/**
 * Hesabın açılış bakiyesi o gün sayılır mı: açılış tarihi yoksa her gün, varsa o günden
 * itibaren. Açılış bakiyesi açılış günündeki bakiyedir; daha önceki bir günün bakiyesine
 * (geçmiş ay) katılmaz.
 */
export function openedBy(account: Account, date: IsoDate): boolean {
  return account.openingDate === undefined || account.openingDate <= date;
}

/**
 * O günün sonundaki toplam bakiye: o güne kadar açılmış hesapların açılış bakiyesi + o güne
 * kadarki işlemler. Döngüsü olan kartın harcaması, son ödeme günü gelmemiş taksitleri kadar geri
 * eklenir: o para henüz hesaptan çıkmadı, tahminde ekstre gününde çıkar.
 */
export function currentBalance(data: ScryeData, today: IsoDate): Kurus {
  const notYetDue = forecastCards(data, today).map((c) => debtDueFrom(c.cycle, c.charges, today));
  return sumMoney([
    ...data.accounts.map((a) => (openedBy(a, today) ? (a.openingBalance ?? 0) : 0)),
    ...data.transactions
      .filter((t) => t.date <= today)
      .map((t) => (t.kind === "income" ? t.amount : -t.amount)),
    ...notYetDue,
  ]);
}

export function settledRefs(data: ScryeData): SettledRef[] {
  return data.transactions.flatMap((t) =>
    t.itemId && t.planned ? [{ itemId: t.itemId, nominal: t.planned }] : [],
  );
}

/**
 * Bu ay yapılmış, bir kaleme bağlı olmayan giderler (değişken bütçeden düşer). Taksitli alım
 * değişken harcama değildir: taksitleri ekstrelerde ayrıca görünür.
 */
export function variableSpent(data: ScryeData, today: IsoDate): Kurus {
  const month = today.slice(0, 7);
  return sumMoney(
    data.transactions
      .filter(
        (t) =>
          t.kind === "expense" &&
          !t.itemId &&
          !t.installments &&
          t.date.startsWith(month) &&
          t.date <= today,
      )
      .map((t) => t.amount),
  );
}

/** "Bunu alırsam?" sorusu: kaydedilmez, yalnız ikinci tahmin çizgisi için. */
export interface Scenario {
  name: string;
  /** Toplam tutar, pozitif kuruş. */
  amount: Kurus;
  installments: number;
  date: IsoDate;
  /** Kart seçilirse taksitler ekstrelere, değilse ayda bir tarihten itibaren düşer. */
  accountId?: string;
}

export const SCENARIO_ID = "senaryo";

export function buildForecast(
  data: ScryeData,
  today: IsoDate,
  horizonDays = 120,
  scenario?: Scenario,
): Forecast {
  const budget = data.config.variableBudget;
  const account = scenario && data.accounts.find((a) => a.id === scenario.accountId);
  const onCard = scenario && account && cardCycleOf(account) ? scenario : undefined;
  const extraItems: PlannedItem[] =
    scenario && !onCard
      ? splitInstallments(scenario.amount, Math.max(1, scenario.installments)).map((amount, i) => ({
          id: `${SCENARIO_ID}-${i + 1}`,
          name: scenario.name,
          kind: "expense",
          amount,
          rule: { freq: "once", start: addMonths(scenario.date, i) },
        }))
      : [];
  // İleri tarihli işlemler (kart dışı): tarihlerinde tek seferlik kalem gibi.
  const d = dictOf();
  const cardIds = new Set(data.accounts.filter((a) => cardCycleOf(a)).map((a) => a.id));
  const futureItems: PlannedItem[] = data.transactions
    .filter((t) => t.date > today && !(t.accountId && cardIds.has(t.accountId)))
    .map((t) => ({
      id: `islem:${t.id}`,
      name: t.note || t.category || (t.kind === "income" ? d.common.income : d.common.spending),
      kind: t.kind,
      amount: t.amount,
      rule: { freq: "once", start: t.date },
    }));
  const extraCharges = onCard
    ? [
        {
          accountId: onCard.accountId!,
          charge: {
            id: SCENARIO_ID,
            name: onCard.name,
            date: onCard.date,
            amount: onCard.amount,
            installments: Math.max(1, onCard.installments),
          },
        },
      ]
    : [];
  const result = forecast({
    today,
    openingBalance: currentBalance(data, today),
    cards: forecastCards(data, undefined, extraCharges),
    items: [...data.items, ...futureItems, ...extraItems],
    horizonDays,
    settled: settledRefs(data),
    lookbackFrom: `${today.slice(0, 7)}-01`,
    variableBudget: budget
      ? { monthly: budget, spentThisMonth: variableSpent(data, today) }
      : undefined,
  });
  // Motor ekstre olayını Türkçe adlandırır ("Kart ekstresi"); ekranda arayüz dilinde olsun.
  const accountNames = new Map(data.accounts.map((a) => [a.id, a.name]));
  for (const day of result.days) {
    for (const e of day.events) {
      const card = e.card && accountNames.get(e.card.accountId);
      if (card) e.name = d.upcoming.statementName(card);
    }
  }
  return result;
}

/**
 * Kategori listesi: kullanıcınınki ya da hazır liste, artı veride kullanılıp listede olmayanlar.
 * Kategori adı veridir: hazır liste arayüz dilini değil veri klasörünün dilini (`config.lang`)
 * izler; Türkçe klasör İngilizce arayüzde de Türkçe kategorilerle kalır, karışık liste olmaz.
 */
export function categoriesOf(
  data: ScryeData,
  lang: Lang = data.config.lang ?? getLang(),
): string[] {
  const base: string[] = data.config.categories ?? defaultCategories(lang);
  const seen = new Set(base.map((c) => c.toLocaleLowerCase("tr")));
  const extra: string[] = [];
  for (const c of [
    ...data.items.map((i) => i.category),
    ...data.transactions.map((t) => t.category),
  ]) {
    if (!c) continue;
    const key = c.toLocaleLowerCase("tr");
    if (!seen.has(key)) {
      seen.add(key);
      extra.push(c);
    }
  }
  return [...base, ...extra];
}

/**
 * Gider türünün önerilen kategorisi: listede uyan ad varsa listedeki yazımıyla, yoksa türün ilk
 * adı (taksit için hazır listede karşılık olmadığından "Taksit"). Tür yoksa boş. Önce arayüz
 * dilindeki adlar, sonra öbür dildekiler aranır (Türkçe veriyi İngilizce arayüzde de bulur).
 */
export function groupCategory(
  group: ItemGroup | "none",
  categories: readonly string[],
  lang: Lang = getLang(),
): string {
  if (group === "none") return "";
  const other: Lang = lang === "tr" ? "en" : "tr";
  const names = [...t(lang).categories[group], ...t(other).categories[group]];
  for (const name of names) {
    const key = name.toLocaleLowerCase("tr");
    const found = categories.find((c) => c.toLocaleLowerCase("tr") === key);
    if (found) return found;
  }
  return names[0]!;
}

// ---------- takvim ----------

export interface CalendarCell {
  date: IsoDate;
  inMonth: boolean;
}

/** Ayın pazartesiden başlayan tam haftaları. `ym`: "2026-12". */
export function monthCells(ym: string): CalendarCell[] {
  const first = `${ym}-01`;
  const { year, month } = parseIsoDate(first);
  const last = `${ym}-${String(daysInMonth(year, month)).padStart(2, "0")}`;
  const start = addDays(first, -(weekday(first) - 1));
  const end = addDays(last, 7 - weekday(last));
  const cells: CalendarCell[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    cells.push({ date: d, inMonth: d.startsWith(ym) });
  }
  return cells;
}

export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number) as [number, number];
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Kural önizlemesi: geçerliyse sonraki n tarih, değilse boş. */
export function previewDates(rule: RecurrenceRule, from: IsoDate, n = 5): Occurrence[] {
  try {
    return nextOccurrences(rule, from, n);
  } catch {
    return [];
  }
}

// ---------- kimlik ----------

const TR_ASCII: Record<string, string> = {
  ç: "c",
  ğ: "g",
  ı: "i",
  i: "i",
  ö: "o",
  ş: "s",
  ü: "u",
  â: "a",
  î: "i",
  û: "u",
};

/** Ada göre ASCII dosya adı: "Kira (ev)" → "kira-ev". */
export function slugify(name: string): string {
  const ascii = name
    .toLocaleLowerCase("tr")
    .replace(/['’]/g, "")
    .replace(/[çğıöşüâîû]/g, (c) => TR_ASCII[c] ?? c)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ");
  const slug = ascii
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
  return slug || "kalem";
}

/** `base` alınmışsa sonuna -2, -3 … ekler. */
export function uniqueId(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const id = `${base}-${n}`;
    if (!taken.has(id)) return id;
  }
}

/** İşlem kimliği: t-YYYYMMDD-xxxx (rastgele 4 harf/rakam). */
export function newTransactionId(
  date: IsoDate,
  taken: ReadonlySet<string>,
  random = Math.random,
): string {
  const day = date.replaceAll("-", "");
  for (;;) {
    const tail = Math.floor(random() * 36 ** 4)
      .toString(36)
      .padStart(4, "0");
    const id = `t-${day}-${tail}`;
    if (!taken.has(id) && ID_PATTERN.test(id)) return id;
  }
}

// ---------- ödendi işaretleme ----------

/**
 * Planlı olay tek tıkla (Yaklaşanlar kutucuğu, "Hepsini işaretle") işaretlenebilir mi: yalnız
 * günü gelmiş (bugün ya da önce) kalem tekrarı. Günü gelmemiş tekrar tek tıkla işaretlenirse
 * bugünün tarihiyle kaydedilir: parası bugün bakiyeye girer, tekrar kendi ayının tahmininden
 * düşer. Böyle erken işaret yalnız pencereden, açıkça yapılır. Kart ekstresi ve ileri tarihli
 * kayıtlı işlem hiç işaretlenmez.
 */
export function quickPayable(event: ForecastEvent, today: IsoDate): boolean {
  return !event.card && !event.itemId.startsWith("islem:") && event.date <= today;
}

/** Ödeme işaretlerken işlem tarihi: geçmişteyse kendi günü, gelecekteyse (erken ödeme) bugün. */
export function payDate(event: ForecastEvent, today: IsoDate): IsoDate {
  return event.date < today ? event.date : today;
}

/** Planlı olayı "ödendi/geldi" yapan işlem; `taken` yeni kimlikle güncellenir. */
export function paymentFor(
  event: ForecastEvent,
  data: ScryeData,
  today: IsoDate,
  taken: Set<string>,
): Transaction {
  const item = data.items.find((i) => i.id === event.itemId);
  const date = payDate(event, today);
  const id = newTransactionId(date, taken);
  taken.add(id);
  return {
    id,
    date,
    kind: event.kind,
    amount: Math.abs(event.amount),
    accountId: item?.accountId,
    category: item?.category,
    itemId: event.itemId,
    planned: event.nominal,
  };
}
