/**
 * Sağ tık menüsünün saf mantığı: sağ tıklanan şeyin (hedef) türüne ve ortama göre hangi eylemlerin
 * görüneceği. Çizim ve eylemlerin kendisi `AppContextMenu.tsx`'te; burada React ve DOM yok.
 *
 * Hedefler:
 *   text     metin kutusu: Kes / Kopyala / Yapıştır / Tümünü seç
 *   tx       kayıtlı işlem satırı: Düzenle, Tutarı kopyala, Sil (onaylı)
 *   planned  ödenmemiş planlı kalem: Ödendi/Geldi, Düzenli kalemi düzenle, Tutarı kopyala
 *   day      takvim günü: Bu güne gider ekle, Bu güne gelir ekle
 *   item     Düzenli tablosundaki kalem: Düzenle, Sil (onaylı)
 *   general  boş alan: (seçili metin varsa) Kopyala, Gider ekle, Gelir ekle
 * Salt okunur klasörde kayıt değiştiren eylemler (ekle, sil, ödendi) görünmez; düzenleme
 * penceresi açılır ama kaydetmez (satıra tıklamakla aynı).
 */
import type { Forecast, ForecastEvent, IsoDate, Kurus } from "@/core";
import type { RuleItem, Transaction } from "@/storage";
import { quickPayable } from "./model";

export type MenuTarget =
  | {
      type: "text";
      /** Yazılabilir mi (readonly ya da disabled değil). */
      editable: boolean;
      /** Seçili metin var mı (parola kutusunda hep yok sayılır). */
      hasSelection: boolean;
      /** Kutu boş mu. */
      empty: boolean;
    }
  | { type: "tx"; tx: Transaction; amount: Kurus; title?: string }
  | {
      type: "planned";
      amount: Kurus;
      income: boolean;
      /** Tahmindeki olay; "ödendi" yalnız buna bağlanabilir. */
      event?: ForecastEvent;
      /** Düzenli kalem kimliği (ekstre satırında yok). */
      itemId?: string;
      /**
       * Ödenmemiş tekrarın nominal tarihi: olay verilmediyse menü açılırken tahminde aranır
       * (`resolveTarget`). Verilmezse (ör. karttan çekilmiş) "ödendi" görünmez.
       */
      nominal?: IsoDate;
      title?: string;
    }
  | { type: "day"; date: IsoDate; title?: string }
  | { type: "item"; item: RuleItem; broken?: boolean }
  | { type: "general"; selection: boolean };

export type MenuActionId =
  | "cut"
  | "copy"
  | "paste"
  | "selectAll"
  | "copySelection"
  | "editTx"
  | "deleteTx"
  | "pay"
  | "payEarly"
  | "editItem"
  | "deleteItem"
  | "copyAmount"
  | "addExpense"
  | "addIncome";

export interface MenuEntry {
  id: MenuActionId;
  disabled?: boolean;
  /** Kırmızı, iki adımlı onaylı eylem. */
  danger?: boolean;
  /** Üstüne ayırıcı çizgi. */
  separated?: boolean;
}

export interface MenuEnv {
  today: IsoDate;
  readOnly: boolean;
  /** Uygulama kabuğu eylemleri bağladı mı (ilk kurulum ekranında bağlı değil). */
  hasActions: boolean;
  /** Pano okunabiliyor mu (`navigator.clipboard.readText`). */
  canPaste: boolean;
}

/**
 * Planlı olayda "ödendi" türü: günü gelmişse tek tık ("pay"), gelmemişse erken ödeme penceresi
 * ("early"). Kart ekstresi ve ileri tarihli işlem işaretlenmez (Takvim gün paneliyle aynı kural).
 */
export function payKind(event: ForecastEvent | undefined, today: IsoDate): "pay" | "early" | null {
  if (!event || event.card || event.itemId.startsWith("islem:")) return null;
  return quickPayable(event, today) ? "pay" : "early";
}

/** Düzenli kalemin bir tekrarını tahminde bulur (gecikmiş ya da önümüzdeki günler). */
export function findEvent(
  forecast: Forecast | null,
  itemId: string,
  nominal: IsoDate,
): ForecastEvent | undefined {
  if (!forecast) return undefined;
  const match = (e: ForecastEvent) => e.itemId === itemId && e.nominal === nominal;
  return forecast.overdue.find(match) ?? forecast.days.flatMap((d) => d.events).find(match);
}

/** Planlı hedefin olayını tahminden tamamlar (Defter hareketlerinde satırın tahmini yok). */
export function resolveTarget<T extends MenuTarget>(target: T, forecast: Forecast | null): T {
  if (target.type !== "planned" || target.event || !target.itemId || !target.nominal) return target;
  const event = findEvent(forecast, target.itemId, target.nominal);
  return event ? { ...target, event } : target;
}

/** Hedefe göre menü satırları; boş dizi menünün hiç açılmaması demektir. */
export function menuEntries(target: MenuTarget, env: MenuEnv): MenuEntry[] {
  const write = env.hasActions && !env.readOnly;
  const out: MenuEntry[] = [];
  const push = (id: MenuActionId, extra: Omit<MenuEntry, "id"> = {}) => out.push({ id, ...extra });

  switch (target.type) {
    case "text":
      if (target.editable) push("cut", { disabled: !target.hasSelection });
      push("copy", { disabled: !target.hasSelection });
      if (target.editable && env.canPaste) push("paste");
      push("selectAll", { disabled: target.empty, separated: true });
      break;
    case "tx":
      if (!env.hasActions) break;
      push("editTx");
      push("copyAmount");
      if (write) push("deleteTx", { danger: true, separated: true });
      break;
    case "planned": {
      const kind = write ? payKind(target.event, env.today) : null;
      if (kind) push(kind === "pay" ? "pay" : "payEarly");
      if (target.itemId && env.hasActions) push("editItem");
      push("copyAmount");
      break;
    }
    case "day":
      if (!write) break;
      push("addExpense");
      push("addIncome");
      break;
    case "item":
      if (!env.hasActions) break;
      push("editItem", { disabled: target.broken });
      if (write) push("deleteItem", { danger: true, separated: true });
      break;
    case "general":
      if (target.selection) push("copySelection");
      if (write) {
        push("addExpense", { separated: target.selection });
        push("addIncome");
      }
      break;
  }
  return out;
}

/** Metin seçimi ve yapıştırma olan giriş türleri (number, date, checkbox… değil). */
const TEXT_INPUT_TYPES = new Set(["", "text", "search", "email", "url", "tel", "password"]);

/** Giriş kutusu türü metin düzenlemeye uygun mu (`type` özniteliğinin küçük harfli değeri). */
export function isTextInputType(type: string): boolean {
  return TEXT_INPUT_TYPES.has(type.toLowerCase());
}
