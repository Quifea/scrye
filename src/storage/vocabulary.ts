/**
 * Bilingual names for data folder paths, keys, and values. The reader accepts both languages.
 * The writer uses the language from `scrye.yaml`. The app uses canonical English names internally.
 */

export type Lang = "tr" | "en";
export const LANGS: readonly Lang[] = ["tr", "en"];
export const DEFAULT_LANG: Lang = "tr";

type Words = Record<Lang, string>;

/** The settings file has the same name in both languages and specifies the folder language. */
export const CONFIG_FILE = "scrye.yaml";

export const PATHS = {
  accounts: { tr: "hesaplar.yaml", en: "accounts.yaml" },
  rulesDir: { tr: "kurallar", en: "rules" },
  transactionsDir: { tr: "islemler", en: "transactions" },
} as const satisfies Record<string, Words>;

/** Maps canonical field names to keys in both languages. */
export type FieldSet<K extends string> = Record<K, Words>;

export const CONFIG_FIELDS = {
  version: { tr: "surum", en: "version" },
  lang: { tr: "dil", en: "language" },
  nick: { tr: "nick", en: "nick" },
  currency: { tr: "para_birimi", en: "currency" },
  variableBudget: { tr: "degisken_butce", en: "variable_budget" },
  categories: { tr: "kategoriler", en: "categories" },
  /** Maps category names to monthly limits. */
  budgets: { tr: "butceler", en: "budgets" },
  /** Maps category names to icon and color settings, e.g. `{ simge: 🛒, renk: yesil }`. */
  categoryIcons: { tr: "kategori_simgeleri", en: "category_icons" },
  /** Minimum balance threshold for warnings. */
  buffer: { tr: "tampon", en: "buffer" },
  /** Additional period calendars shown on the calendar page. */
  rangeCalendars: { tr: "takvimler", en: "calendars" },
  /** Maps custom icon names to SVG. */
  customIcons: { tr: "ozel_simgeler", en: "custom_icons" },
  /** Quick-entry templates. */
  quickTemplates: { tr: "hizli_sablonlar", en: "quick_templates" },
  importRules: { tr: "ice_aktarma_kurallari", en: "import_rules" },
} as const satisfies FieldSet<string>;

export const IMPORT_RULE_FIELDS = {
  match: { tr: "icerir", en: "contains" },
  category: { tr: "kategori", en: "category" },
} as const satisfies FieldSet<string>;

/** Fields in a `hizli_sablonlar:` template. */
export const QUICK_TEMPLATE_FIELDS = {
  name: { tr: "ad", en: "name" },
  amount: { tr: "tutar", en: "amount" },
  category: { tr: "kategori", en: "category" },
  method: { tr: "odeme", en: "payment" },
} as const satisfies FieldSet<string>;

/** Payment method values. See `ui/payMethod.ts`. */
export const PAY_METHOD_VALUES = {
  cash: { tr: "nakit", en: "cash" },
  debit: { tr: "kart", en: "debit" },
  credit: { tr: "kredi", en: "credit" },
} as const satisfies ValueSet<string>;

/** Fields in a `takvimler:` entry. */
export const RANGE_CALENDAR_FIELDS = {
  name: { tr: "ad", en: "name" },
  kind: { tr: "tur", en: "kind" },
  day: { tr: "gun", en: "day" },
  start: { tr: "baslangic", en: "start" },
  end: { tr: "bitis", en: "end" },
} as const satisfies FieldSet<string>;

export const RANGE_KIND_VALUES = {
  monthly: { tr: "aylik", en: "monthly" },
  biweekly: { tr: "iki_hafta", en: "biweekly" },
  custom: { tr: "ozel", en: "custom" },
} as const satisfies ValueSet<string>;

export const ACCOUNTS_ROOT = { accounts: { tr: "hesaplar", en: "accounts" } } as const;

export const ACCOUNT_FIELDS = {
  id: { tr: "id", en: "id" },
  name: { tr: "ad", en: "name" },
  type: { tr: "tur", en: "type" },
  openingBalance: { tr: "acilis_bakiyesi", en: "opening_balance" },
  openingDate: { tr: "acilis_tarihi", en: "opening_date" },
  statementDay: { tr: "kesim_gunu", en: "statement_day" },
  dueDay: { tr: "son_odeme_gunu", en: "due_day" },
} as const satisfies FieldSet<string>;

export const RULE_FIELDS = {
  name: { tr: "ad", en: "name" },
  kind: { tr: "tur", en: "kind" },
  amount: { tr: "tutar", en: "amount" },
  category: { tr: "kategori", en: "category" },
  account: { tr: "hesap", en: "account" },
  repeat: { tr: "tekrar", en: "repeat" },
  start: { tr: "baslangic", en: "start" },
  every: { tr: "her", en: "every" },
  days: { tr: "gunler", en: "days" },
  end: { tr: "bitis", en: "end" },
  count: { tr: "adet", en: "count" },
  weekend: { tr: "hafta_sonu", en: "weekend" },
  missingDay: { tr: "olmayan_gun", en: "missing_day" },
  exceptions: { tr: "istisnalar", en: "exceptions" },
  group: { tr: "grup", en: "group" },
  /** Item icon and color, with category defaults. See ICON_VALUES and COLOR_VALUES. */
  icon: { tr: "simge", en: "icon" },
  color: { tr: "renk", en: "color" },
} as const satisfies FieldSet<string>;

/** Fields for each category in `kategori_simgeleri:`. */
export const ICON_STYLE_FIELDS = {
  icon: { tr: "simge", en: "icon" },
  color: { tr: "renk", en: "color" },
} as const satisfies FieldSet<string>;

export const EXCEPTION_FIELDS = {
  date: { tr: "tarih", en: "date" },
  skip: { tr: "atla", en: "skip" },
  amount: { tr: "tutar", en: "amount" },
  moveTo: { tr: "tasi", en: "move_to" },
} as const satisfies FieldSet<string>;

/** CSV columns in write order. */
export const TRANSACTION_FIELDS = {
  id: { tr: "id", en: "id" },
  date: { tr: "tarih", en: "date" },
  kind: { tr: "tur", en: "kind" },
  amount: { tr: "tutar", en: "amount" },
  account: { tr: "hesap", en: "account" },
  category: { tr: "kategori", en: "category" },
  item: { tr: "kalem", en: "item" },
  planned: { tr: "planlanan", en: "planned" },
  note: { tr: "aciklama", en: "note" },
  /** Optional card installment count column, written when needed. */
  installments: { tr: "taksit", en: "installments" },
} as const satisfies FieldSet<string>;

/** Maps canonical values to their spellings in both languages. */
export type ValueSet<V extends string> = Record<V, Words>;

export const KIND_VALUES = {
  income: { tr: "gelir", en: "income" },
  expense: { tr: "gider", en: "expense" },
} as const satisfies ValueSet<string>;

export const ACCOUNT_TYPE_VALUES = {
  cash: { tr: "nakit", en: "cash" },
  bank: { tr: "banka", en: "bank" },
  card: { tr: "kart", en: "card" },
} as const satisfies ValueSet<string>;

export const FREQ_VALUES = {
  once: { tr: "tek", en: "once" },
  weekly: { tr: "haftalik", en: "weekly" },
  monthly: { tr: "aylik", en: "monthly" },
  yearly: { tr: "yillik", en: "yearly" },
} as const satisfies ValueSet<string>;

export const WEEKEND_VALUES = {
  none: { tr: "yok", en: "none" },
  before: { tr: "once", en: "before" },
  after: { tr: "sonra", en: "after" },
} as const satisfies ValueSet<string>;

export const MISSING_DAY_VALUES = {
  clamp: { tr: "son_gun", en: "clamp" },
  skip: { tr: "atla", en: "skip" },
} as const satisfies ValueSet<string>;

export const GROUP_VALUES = {
  subscription: { tr: "abonelik", en: "subscription" },
  bill: { tr: "fatura", en: "bill" },
  installment: { tr: "taksit", en: "installment" },
} as const satisfies ValueSet<string>;

/**
 * Preset icon names used by the UI, with drawings in `ui/glyphs.ts`. Files can use a name
 * such as `simge: market` or a single emoji such as `simge: 🛒`.
 */
export const ICON_VALUES = {
  groceries: { tr: "market", en: "groceries" },
  home: { tr: "ev", en: "home" },
  rent: { tr: "kira", en: "rent" },
  bill: { tr: "fatura", en: "bill" },
  power: { tr: "elektrik", en: "power" },
  water: { tr: "su", en: "water" },
  gas: { tr: "dogalgaz", en: "gas" },
  internet: { tr: "internet", en: "internet" },
  phone: { tr: "telefon", en: "phone" },
  transport: { tr: "ulasim", en: "transport" },
  car: { tr: "araba", en: "car" },
  fuel: { tr: "yakit", en: "fuel" },
  travel: { tr: "seyahat", en: "travel" },
  salary: { tr: "maas", en: "salary" },
  income: { tr: "gelir", en: "income" },
  savings: { tr: "birikim", en: "savings" },
  investment: { tr: "yatirim", en: "investment" },
  bank: { tr: "banka", en: "bank" },
  card: { tr: "kart", en: "card" },
  cash: { tr: "nakit", en: "cash" },
  wallet: { tr: "cuzdan", en: "wallet" },
  loan: { tr: "kredi", en: "loan" },
  tax: { tr: "vergi", en: "tax" },
  subscription: { tr: "abonelik", en: "subscription" },
  food: { tr: "yemek", en: "food" },
  coffee: { tr: "kahve", en: "coffee" },
  health: { tr: "saglik", en: "health" },
  pharmacy: { tr: "eczane", en: "pharmacy" },
  sport: { tr: "spor", en: "sport" },
  education: { tr: "egitim", en: "education" },
  book: { tr: "kitap", en: "book" },
  entertainment: { tr: "eglence", en: "entertainment" },
  music: { tr: "muzik", en: "music" },
  game: { tr: "oyun", en: "game" },
  clothing: { tr: "giyim", en: "clothing" },
  gift: { tr: "hediye", en: "gift" },
  donation: { tr: "bagis", en: "donation" },
  pet: { tr: "evcil", en: "pet" },
  child: { tr: "cocuk", en: "child" },
  repair: { tr: "tamir", en: "repair" },
  other: { tr: "diger", en: "other" },
} as const satisfies ValueSet<string>;

/**
 * Icon colors use the theme's chart palette (`--chart-1` through `--chart-8`) and neutral gray
 * to stay readable across themes.
 */
export const COLOR_VALUES = {
  blue: { tr: "mavi", en: "blue" },
  orange: { tr: "turuncu", en: "orange" },
  teal: { tr: "turkuaz", en: "teal" },
  amber: { tr: "sari", en: "amber" },
  pink: { tr: "pembe", en: "pink" },
  green: { tr: "yesil", en: "green" },
  purple: { tr: "mor", en: "purple" },
  red: { tr: "kirmizi", en: "red" },
  gray: { tr: "gri", en: "gray" },
} as const satisfies ValueSet<string>;

/** Monday is 1. */
export const WEEKDAY_VALUES = {
  "1": { tr: "pzt", en: "mon" },
  "2": { tr: "sal", en: "tue" },
  "3": { tr: "car", en: "wed" },
  "4": { tr: "per", en: "thu" },
  "5": { tr: "cum", en: "fri" },
  "6": { tr: "cmt", en: "sat" },
  "7": { tr: "paz", en: "sun" },
} as const satisfies ValueSet<string>;

export const LAST_DAY: Words = { tr: "son", en: "last" };
export const TRUE_WORDS = ["evet", "true", "yes"];
export const FALSE_WORDS = ["hayir", "false", "no"];

/** Lowercases hand-written values and folds Turkish letters to ASCII for comparison. */
export function normalizeWord(text: string): string {
  return text
    .trim()
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/\s+/g, "_");
}

/** Returns the canonical value, or null if unrecognized. */
export function lookupValue<V extends string>(set: ValueSet<V>, text: string): V | null {
  const word = normalizeWord(text);
  for (const [canonical, words] of Object.entries(set) as [V, Words][]) {
    if (words.tr === word || words.en === word) return canonical;
  }
  return null;
}

/** Lists accepted options for a validation error. */
export function choices(set: ValueSet<string>, lang: Lang): string {
  return Object.values<Words>(set)
    .map((w) => w[lang])
    .join(", ");
}
