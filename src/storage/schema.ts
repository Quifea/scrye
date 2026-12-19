/** Canonical data folder model. See docs/veri-formati.md for the file format. */
import type { IsoDate, ItemKind, Kurus, PlannedItem } from "../core";
import type { ImportRule } from "../io/importRules";
import type { COLOR_VALUES, ICON_VALUES, Lang } from "./vocabulary";

/** Canonical English name of a preset icon. */
export type IconName = keyof typeof ICON_VALUES;

/** Named chart palette color. See COLOR_VALUES. */
export type IconColor = keyof typeof COLOR_VALUES;

/**
 * Optional user-selected icon and color, with automatic defaults for omitted values.
 * `icon` accepts one emoji ("🛒") or a preset name ("groceries").
 */
export interface IconStyle {
  icon?: string;
  color?: IconColor;
}

/** Current write schema. Folders with newer schemas open read-only. */
export const SCHEMA_VERSION = 1;

export interface ScryeConfig {
  version: number;
  lang: Lang;
  nick?: string;
  /** ISO 4217 currency code. Defaults to TRY. */
  currency: string;
  /** Monthly variable spending budget. */
  variableBudget?: Kurus;
  /** User-defined categories. The app suggests defaults when omitted. */
  categories?: string[];
  /** Monthly category limits in positive minor units, stored in `butceler:`. */
  budgets?: Record<string, Kurus>;
  /** Category icons and colors, stored in `kategori_simgeleri:`. */
  categoryIcons?: Record<string, IconStyle>;
  /**
   * Balance warning threshold in positive minor units, stored in `tampon:`.
   * When omitted, the app warns only when the balance goes negative.
   */
  buffer?: Kurus;
  /** Additional period calendars below the monthly calendar, stored in `takvimler:`. */
  rangeCalendars?: RangeCalendar[];
  /**
   * Custom icon names mapped to SVG in `ozel_simgeler:`. Categories and items refer to them
   * with `simge: "@ad"`. SVG is sanitized on every render.
   */
  customIcons?: Record<string, string>;
  /** One-click expense templates for quick entry in the ledger, stored in `hizli_sablonlar:`. */
  quickTemplates?: QuickTemplate[];
  /** The first matching import rule supplies the suggested category. */
  importRules?: Pick<ImportRule, "match" | "category">[];
}

/** Canonical payment methods for Turkish values Nakit, Kart, and Kredi. */
export type PayMethodName = "cash" | "debit" | "credit";

/** Quick-entry template whose name becomes the note. Category and payment method are optional. */
export interface QuickTemplate {
  name: string;
  /** Positive minor units. */
  amount: Kurus;
  category?: string;
  method?: PayMethodName;
}

/** Custom icon name: `@` followed by lowercase letters, digits, and hyphens. */
export const CUSTOM_ICON_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/**
 * In extra calendars, `monthly` spans from `day` to the same day next month, both inclusive.
 * `biweekly` uses 14-day periods from `anchor`. `custom` is a fixed date range.
 */
export type RangeSpec =
  | { kind: "monthly"; day: number }
  | { kind: "biweekly"; anchor: IsoDate }
  | { kind: "custom"; start: IsoDate; end: IsoDate };

export interface RangeCalendar {
  name: string;
  spec: RangeSpec;
}

/**
 * User-visible item group. When `grup:` is absent, the UI infers the group from the rule.
 * See `groupOf` in `ui/ledger.ts`.
 */
export type ItemGroup = "subscription" | "bill" | "installment";

export type AccountType = "cash" | "bank" | "card";

export interface Account {
  /** Short ASCII identifier used to link rules and transactions to the account. */
  id: string;
  name: string;
  type: AccountType;
  openingBalance?: Kurus;
  openingDate?: IsoDate;
  /** Card statement closing day (1–31). */
  statementDay?: number;
  /** Card payment due day (1–31). */
  dueDay?: number;
}

/** Recurring or one-time item stored at `kurallar/<id>.md`. */
export interface RuleItem extends PlannedItem {
  /** Free-form Markdown note after the frontmatter, preserved as written. */
  note: string;
  /** Subscription, bill, or installment. Inferred from the rule when omitted. */
  group?: ItemGroup;
  /** Item icon, with fallbacks to the category icon and then automatic styling. */
  icon?: string;
  /** Item color, with a fallback to the category color. */
  color?: IconColor;
}

/** Actual transaction stored as a row in `islemler/YYYY/YYYY-MM.csv`. */
export interface Transaction {
  id: string;
  date: IsoDate;
  kind: ItemKind;
  /** Positive minor units. */
  amount: Kurus;
  accountId?: string;
  category?: string;
  /** For a scheduled payment, the item ID and the nominal occurrence date. */
  itemId?: string;
  planned?: IsoDate;
  note?: string;
  /** Card installment count (2–48). The amount is the purchase total. */
  installments?: number;
  /** Unknown columns preserved when rewriting the file. */
  extra?: Record<string, string>;
}

/** Filenames and IDs use ASCII letters, digits, hyphens, and underscores. */
export const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
