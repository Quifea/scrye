/**
 * Arayüzün saf yardımcıları: bakiye, tahmin girdisi, takvim ızgarası, kimlik üretimi,
 * Türkçe tarih ve tutar metinleri. React bilmez; testleri model.test.ts.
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
  type IsoDate,
  type Kurus,
  type MonthDay,
  type Occurrence,
  type RecurrenceRule,
  type SettledRef,
  type PlannedItem,
  type Weekday,
} from "@/core";
import {
  ID_PATTERN,
  type Account,
  type ItemGroup,
  type ScryeData,
  type Transaction,
} from "@/storage";

export const MONTHS = [
  "Ocak",
  "Şubat",
  "Mart",
  "Nisan",
  "Mayıs",
  "Haziran",
  "Temmuz",
  "Ağustos",
  "Eylül",
  "Ekim",
  "Kasım",
  "Aralık",
] as const;

/** 1 = pazartesi. */
export const WEEKDAYS: Record<Weekday, { short: string; long: string }> = {
  1: { short: "Pzt", long: "pazartesi" },
  2: { short: "Sal", long: "salı" },
  3: { short: "Çar", long: "çarşamba" },
  4: { short: "Per", long: "perşembe" },
  5: { short: "Cum", long: "cuma" },
  6: { short: "Cmt", long: "cumartesi" },
  7: { short: "Paz", long: "pazar" },
};

export const DEFAULT_CATEGORIES = [
  "Maaş",
  "Ev",
  "Fatura",
  "Market",
  "Yeme-içme",
  "Ulaşım",
  "Sağlık",
  "Kart",
  "Abonelik",
  "Eğitim",
  "Eğlence",
  "Giyim",
  "Elektronik",
  "Diğer",
] as const;

// ---------- metin ----------

/** "14 Aralık" */
export function dayMonth(date: IsoDate): string {
  const { month, day } = parseIsoDate(date);
  return `${day} ${MONTHS[month - 1]}`;
}

/** "14 Aralık 2026, pazartesi" */
export function fullDate(date: IsoDate): string {
  return `${dayMonth(date)} ${date.slice(0, 4)}, ${WEEKDAYS[weekday(date)].long}`;
}

/** "14 Aralık, pazartesi" */
export function dayMonthWeekday(date: IsoDate): string {
  return `${dayMonth(date)}, ${WEEKDAYS[weekday(date)].long}`;
}

/** "Aralık 2026" */
export function monthTitle(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${MONTHS[(m ?? 1) - 1]} ${y}`;
}

/** Kuruşu "1.392,35" biçimine çevirir; float kullanılmaz. */
function groupKurus(abs: Kurus, decimals: boolean): string {
  // Kuruşsuz yazımda en yakın liraya yuvarlanır (19,99 → 20).
  const lira = decimals ? Math.trunc(abs / 100) : Math.round(abs / 100);
  const grouped = String(lira).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return decimals ? `${grouped},${String(abs % 100).padStart(2, "0")}` : grouped;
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
 * Tam tutar, almanak biçiminde "1.392,35 ₺"; eksi işareti gerçek eksi (−).
 * `signed` ise artıya + konur. TRY dışındaki para birimi Intl ile yazılır.
 */
export function money(kurus: Kurus, opts: { signed?: boolean; currency?: string } = {}): string {
  if (amountsAreHidden) return HIDDEN_AMOUNT;
  const currency = opts.currency ?? "TRY";
  const abs = Math.abs(kurus);
  const text = currency === "TRY" ? `${groupKurus(abs, true)} ₺` : formatMoney(abs, currency);
  if (kurus < 0) return `−${text}`;
  return opts.signed && kurus > 0 ? `+${text}` : text;
}

/** Takvim hücresi için kuruşsuz kısa tutar: "17.522 ₺", "−85 ₺". */
export function moneyShort(kurus: Kurus): string {
  if (amountsAreHidden) return HIDDEN_AMOUNT;
  const text = `${groupKurus(Math.abs(kurus), false)} ₺`;
  // Yuvarlanınca 0 olan küçük eksiye "−0 ₺" yazılmaz.
  return kurus <= -50 ? `−${text}` : text;
}

/** "12.500,50" ya da "12500.50" → "12500.50" (parseMoney biçimi). */
export function normalizeAmount(text: string): string {
  const t = text.replace(/[\s₺]/g, "");
  if (t.includes(",")) return t.replace(/\./g, "").replace(",", ".");
  // Yalnız nokta varsa: tek nokta ve sonrasında 1-2 hane ise ondalık, değilse binlik ayırıcı.
  return /^\d+\.\d{1,2}$/.test(t) ? t : t.replace(/\./g, "");
}

/** Elle girilebilen en büyük tutar: 999.999.999,99 ₺ (yazım hatasıyla trilyonları önler). */
export const MAX_AMOUNT: Kurus = 99_999_999_999;

/** Kullanıcının yazdığı tutar → pozitif kuruş; geçersiz, sıfır ya da çok büyükse null. */
export function parseAmount(text: string): Kurus | null {
  try {
    const k = parseMoney(normalizeAmount(text));
    return k > 0 && k <= MAX_AMOUNT ? k : null;
  } catch {
    return null;
  }
}

/** Kuruşu giriş kutusu için yazar: 125050 → "1250,50", 100000 → "1000". */
export function amountInput(kurus: Kurus): string {
  const abs = Math.abs(kurus);
  const frac = abs % 100;
  return frac ? `${Math.trunc(abs / 100)},${String(frac).padStart(2, "0")}` : String(abs / 100);
}

function joinTr(words: string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} ve ${words.at(-1)}`;
}

const UNIT_SUFFIX = ["", "i", "si", "ü", "ü", "i", "sı", "si", "i", "u"] as const;
const TENS_SUFFIX: Record<number, string> = { 10: "u", 20: "si", 30: "u" };

/** Ayın günü için iyelik eki: 1'i, 2'si, 3'ü, 6'sı, 9'u, 10'u, 20'si, 30'u. */
export function daySuffix(n: number): string {
  return `${n}'${n % 10 === 0 ? (TENS_SUFFIX[n] ?? "ı") : UNIT_SUFFIX[n % 10]}`;
}

function monthDayText(d: MonthDay): string {
  return d === "last" ? "son günü" : daySuffix(d);
}

/** Kuralın tek cümlelik Türkçe özeti: "Her ayın 1'i", "Her pazartesi ve perşembe". */
export function describeRule(rule: RecurrenceRule): string {
  const every = rule.interval && rule.interval > 1 ? rule.interval : 1;
  const start = parseIsoDate(rule.start);
  let text: string;
  switch (rule.freq) {
    case "once":
      return `Tek sefer, ${dayMonth(rule.start)} ${start.year}`;
    case "weekly": {
      const days = (rule.weekdays ?? [weekday(rule.start)]).map((d) => WEEKDAYS[d].long);
      text = every > 1 ? `${every} haftada bir ${joinTr(days)}` : `Her ${joinTr(days)}`;
      break;
    }
    case "monthly": {
      const days = (rule.monthDays ?? [start.day]).map(monthDayText);
      text = every > 1 ? `${every} ayda bir, ayın ${joinTr(days)}` : `Her ayın ${joinTr(days)}`;
      break;
    }
    case "yearly":
      text = `Her yıl ${dayMonth(rule.start)}`;
      break;
  }
  if (rule.count) text += `, ${rule.count} kez`;
  else if (rule.end)
    text += `, ${dayMonth(rule.end)} ${parseIsoDate(rule.end).year} tarihine kadar`;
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
    name: t.note || t.category || "Kart harcaması",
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
 * Bugünkü toplam bakiye: hesapların açılış bakiyesi + bugüne kadarki işlemler. Döngüsü olan
 * kartın harcaması, son ödeme günü gelmemiş taksitleri kadar geri eklenir: o para henüz
 * hesaptan çıkmadı, tahminde ekstre gününde çıkar.
 */
export function currentBalance(data: ScryeData, today: IsoDate): Kurus {
  const notYetDue = forecastCards(data, today).map((c) => debtDueFrom(c.cycle, c.charges, today));
  return sumMoney([
    ...data.accounts.map((a) => a.openingBalance ?? 0),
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
  const cardIds = new Set(data.accounts.filter((a) => cardCycleOf(a)).map((a) => a.id));
  const futureItems: PlannedItem[] = data.transactions
    .filter((t) => t.date > today && !(t.accountId && cardIds.has(t.accountId)))
    .map((t) => ({
      id: `islem:${t.id}`,
      name: t.note || t.category || (t.kind === "income" ? "Gelir" : "Harcama"),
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
  return forecast({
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
}

/** Kategori listesi: kullanıcınınki ya da hazır liste, artı veride kullanılıp listede olmayanlar. */
export function categoriesOf(data: ScryeData): string[] {
  const base: string[] = data.config.categories ?? [...DEFAULT_CATEGORIES];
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

const GROUP_CATEGORIES: Record<ItemGroup, readonly string[]> = {
  bill: ["Fatura"],
  subscription: ["Abonelik"],
  installment: ["Taksit", "Kredi"],
};

/**
 * Gider türünün önerilen kategorisi: listede uyan ad varsa listedeki yazımıyla, yoksa türün ilk
 * adı (taksit için hazır listede karşılık olmadığından "Taksit"). Tür yoksa boş.
 */
export function groupCategory(group: ItemGroup | "none", categories: readonly string[]): string {
  if (group === "none") return "";
  const names = GROUP_CATEGORIES[group];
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
