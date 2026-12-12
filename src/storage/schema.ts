/**
 * Veri klasörünün kanonik modeli. Dosya biçiminin ayrıntısı: docs/veri-formati.md.
 */
import type { IsoDate, ItemKind, Kurus, PlannedItem } from "../core";
import type { Lang } from "./vocabulary";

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
