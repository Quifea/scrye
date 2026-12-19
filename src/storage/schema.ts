/**
 * Veri klasörünün kanonik modeli. Dosya biçiminin ayrıntısı: docs/veri-formati.md.
 */
import type { IsoDate, ItemKind, Kurus, PlannedItem } from "../core";
import type { ImportRule } from "../io/importRules";
import type { COLOR_VALUES, ICON_VALUES, Lang } from "./vocabulary";

/** Hazır ikon listesindeki ad (kanonik, İngilizce). */
export type IconName = keyof typeof ICON_VALUES;

/** Simge rengi: grafik paletinden ad (bkz. COLOR_VALUES). */
export type IconColor = keyof typeof COLOR_VALUES;

/**
 * Kullanıcının seçtiği simge ve renk; ikisi de isteğe bağlı, olmayan otomatik kalır.
 * `icon`: tek bir emoji ("🛒") ya da hazır listeden ad ("groceries").
 */
export interface IconStyle {
  icon?: string;
  color?: IconColor;
}

/** Bu sürümün yazdığı şema. Daha yeni sürümlü klasör salt okunur açılır. */
export const SCHEMA_VERSION = 1;

export interface ScryeConfig {
  version: number;
  lang: Lang;
  nick?: string;
  /** ISO 4217, varsayılan TRY. */
  currency: string;
  /** Aylık değişken harcama bütçesi. */
  variableBudget?: Kurus;
  /** Kullanıcının kategori listesi; yoksa uygulama hazır listeyi önerir. */
  categories?: string[];
  /** Kategori başına aylık harcama sınırı (pozitif kuruş); `butceler:` eşlemi. */
  budgets?: Record<string, Kurus>;
  /** Kategori başına simge ve renk; `kategori_simgeleri:` eşlemi. */
  categoryIcons?: Record<string, IconStyle>;
  /** "Bu tutarın altına inme" eşiği (pozitif kuruş); `tampon:`. Yoksa yalnız eksi gün uyarılır. */
  buffer?: Kurus;
  /** Takvim sayfasında ay takviminin altındaki ek dönem takvimleri; `takvimler:` listesi. */
  rangeCalendars?: RangeCalendar[];
  /**
   * Yapay zekâyla çizilen simgeler: ad → SVG metni; `ozel_simgeler:`. Kategori ve kalem bunlara
   * `simge: "@ad"` ile bağlanır. Metin güvenilmez sayılır, her çizimde yeniden temizlenir.
   */
  customIcons?: Record<string, string>;
  /** Defter > Hızlı giriş'te tek tıkla yazılan harcamalar; `hizli_sablonlar:` listesi. */
  quickTemplates?: QuickTemplate[];
  /** Banka ekstresinde ilk eşleşen kuralın kategorisi önerilir. */
  importRules?: Pick<ImportRule, "match" | "category">[];
}

/** Ödeme yolu (hesap adı değil): Nakit → `cash`, Kart → `debit`, Kredi → `credit`. */
export type PayMethodName = "cash" | "debit" | "credit";

/** Hızlı giriş şablonu: ad işlemin notu olur; kategori ve ödeme yolu isteğe bağlı. */
export interface QuickTemplate {
  name: string;
  /** Pozitif kuruş. */
  amount: Kurus;
  category?: string;
  method?: PayMethodName;
}

/** Özel simge adı: `@` sonrası küçük harf, rakam ve tire. */
export const CUSTOM_ICON_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/**
 * Ek takvimin dönemi. `monthly`: ayın `day`. günü ile sonraki ayın aynı günü, ikisi de dahil
 * (Lilith'in "15-15"i); `biweekly`: `anchor`'dan başlayan 14 günlük bloklar; `custom`: sabit aralık.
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
 * Kalemin kullanıcıya görünen grubu. Dosyada `grup:` alanı isteğe bağlıdır; yoksa
 * arayüz grubu kuraldan çıkarır (bkz. `ui/ledger.ts` `groupOf`).
 */
export type ItemGroup = "subscription" | "bill" | "installment";

export type AccountType = "cash" | "bank" | "card";

export interface Account {
  /** ASCII kısa ad; kurallar ve işlemler hesaba bununla bağlanır. */
  id: string;
  name: string;
  type: AccountType;
  openingBalance?: Kurus;
  openingDate?: IsoDate;
  /** Kart: hesap kesim günü (1-31). */
  statementDay?: number;
  /** Kart: son ödeme günü (1-31). */
  dueDay?: number;
}

/** Tekrarlı ya da tek seferlik kalem; `kurallar/<id>.md` dosyası. */
export interface RuleItem extends PlannedItem {
  /** Frontmatter'dan sonraki serbest not (Markdown), olduğu gibi. */
  note: string;
  /** Abonelik, fatura ya da taksit; yoksa kuraldan çıkarılır. */
  group?: ItemGroup;
  /** Kalemin kendi simgesi; yoksa kategorininki, o da yoksa otomatik. */
  icon?: string;
  /** Kalemin kendi rengi; yoksa kategorininki. */
  color?: IconColor;
}

/** Gerçekleşen işlem; `islemler/YYYY/YYYY-MM.csv` içinde bir satır. */
export interface Transaction {
  id: string;
  date: IsoDate;
  kind: ItemKind;
  /** Pozitif kuruş. */
  amount: Kurus;
  accountId?: string;
  category?: string;
  /** Planlanmış bir kalemin ödemesiyse kalemin id'si ve tekrarın nominal tarihi. */
  itemId?: string;
  planned?: IsoDate;
  note?: string;
  /** Kartla taksitli alım: taksit sayısı (2-48); tutar toplamdır. */
  installments?: number;
  /** Uygulamanın tanımadığı sütunlar; yeniden yazarken korunur. */
  extra?: Record<string, string>;
}

/** Dosya adları ve id'ler için: harf, rakam, tire, alt çizgi; ASCII. */
export const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
