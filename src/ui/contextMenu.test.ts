import { describe, expect, it } from "vitest";
import type { Forecast, ForecastEvent } from "@/core";
import type { RuleItem, Transaction } from "@/storage";
import {
  findEvent,
  isTextInputType,
  menuEntries,
  payKind,
  resolveTarget,
  type MenuEnv,
  type MenuTarget,
} from "./contextMenu";

const TODAY = "2026-12-14";
const ENV: MenuEnv = { today: TODAY, readOnly: false, hasActions: true, canPaste: true };
const tx = { id: "t1", kind: "expense", amount: 25000, date: "2026-12-10" } as Transaction;
const item = { id: "kira", name: "Kira", kind: "expense" } as RuleItem;

function event(over: Partial<ForecastEvent> = {}): ForecastEvent {
  return {
    itemId: "kira",
    name: "Kira",
    kind: "expense",
    amount: -1_500_000,
    nominal: "2026-12-14",
    date: "2026-12-14",
    overdue: false,
    ...over,
  };
}

const ids = (target: MenuTarget, env: Partial<MenuEnv> = {}) =>
  menuEntries(target, { ...ENV, ...env }).map((e) => e.id);

describe("menuEntries: metin kutusu", () => {
  const text = (over: Partial<Extract<MenuTarget, { type: "text" }>> = {}): MenuTarget => ({
    type: "text",
    editable: true,
    hasSelection: true,
    empty: false,
    ...over,
  });

  it("yazılabilir kutuda Kes, Kopyala, Yapıştır, Tümünü seç", () => {
    expect(ids(text())).toEqual(["cut", "copy", "paste", "selectAll"]);
  });

  it("seçim yoksa Kes ve Kopyala pasif; boş kutuda Tümünü seç pasif", () => {
    const entries = menuEntries(text({ hasSelection: false, empty: true }), ENV);
    expect(entries.filter((e) => e.disabled).map((e) => e.id)).toEqual([
      "cut",
      "copy",
      "selectAll",
    ]);
  });

  it("salt okunur kutuda yalnız Kopyala ve Tümünü seç; pano okunamıyorsa Yapıştır yok", () => {
    expect(ids(text({ editable: false }))).toEqual(["copy", "selectAll"]);
    expect(ids(text(), { canPaste: false })).toEqual(["cut", "copy", "selectAll"]);
  });

  it("metin menüsü kabuk bağlı değilken ve salt okunur klasörde de çalışır", () => {
    expect(ids(text(), { hasActions: false, readOnly: true })).toEqual([
      "cut",
      "copy",
      "paste",
      "selectAll",
    ]);
  });
});

describe("menuEntries: satırlar", () => {
  it("kayıtlı işlem: Düzenle, Tutarı kopyala, Sil (onaylı, ayrık)", () => {
    const entries = menuEntries({ type: "tx", tx, amount: -25000 }, ENV);
    expect(entries.map((e) => e.id)).toEqual(["editTx", "copyAmount", "deleteTx"]);
    expect(entries.at(-1)).toMatchObject({ danger: true, separated: true });
  });

  it("salt okunur klasörde silme, ödendi ve ekleme yok", () => {
    const ro = { readOnly: true };
    expect(ids({ type: "tx", tx, amount: -25000 }, ro)).toEqual(["editTx", "copyAmount"]);
    expect(ids({ type: "item", item }, ro)).toEqual(["editItem"]);
    expect(ids({ type: "day", date: TODAY }, ro)).toEqual([]);
    expect(
      ids({ type: "planned", amount: -1, income: false, event: event(), itemId: "kira" }, ro),
    ).toEqual(["editItem", "copyAmount"]);
  });

  it("planlı kalem: günü geldiyse tek tık ödendi, gelmediyse erken ödeme penceresi", () => {
    const planned = (e?: ForecastEvent): MenuTarget => ({
      type: "planned",
      amount: -1_500_000,
      income: false,
      event: e,
      itemId: "kira",
    });
    expect(ids(planned(event()))).toEqual(["pay", "editItem", "copyAmount"]);
    expect(ids(planned(event({ date: "2026-12-20" })))).toEqual([
      "payEarly",
      "editItem",
      "copyAmount",
    ]);
    // Olay yoksa (karttan çekilmiş, tahmin dışı) işaretleme yok.
    expect(ids(planned())).toEqual(["editItem", "copyAmount"]);
  });

  it("ekstre satırı: kalem yok, yalnız tutarı kopyala", () => {
    const card = event({ itemId: "kart:k1", card: {} as ForecastEvent["card"] });
    expect(ids({ type: "planned", amount: -1, income: false, event: card })).toEqual([
      "copyAmount",
    ]);
  });

  it("takvim günü: o güne gider ve gelir ekle", () => {
    expect(ids({ type: "day", date: "2026-12-20" })).toEqual(["addExpense", "addIncome"]);
  });

  it("düzenli kalem: Düzenle ve Sil; bozuk kalemde Düzenle pasif", () => {
    expect(ids({ type: "item", item })).toEqual(["editItem", "deleteItem"]);
    const broken = menuEntries({ type: "item", item, broken: true }, ENV);
    expect(broken[0]).toMatchObject({ id: "editItem", disabled: true });
  });

  it("kabuk bağlı değilken (ilk kurulum) satır menüsü yok", () => {
    expect(ids({ type: "tx", tx, amount: 1 }, { hasActions: false })).toEqual([]);
    expect(ids({ type: "general", selection: false }, { hasActions: false })).toEqual([]);
  });
});

describe("menuEntries: boş alan", () => {
  it("Gider ekle ve Gelir ekle; seçili metin varsa önce Kopyala", () => {
    expect(ids({ type: "general", selection: false })).toEqual(["addExpense", "addIncome"]);
    const entries = menuEntries({ type: "general", selection: true }, ENV);
    expect(entries.map((e) => e.id)).toEqual(["copySelection", "addExpense", "addIncome"]);
    expect(entries[1]).toMatchObject({ separated: true });
  });

  it("salt okunur klasörde seçim yoksa menü hiç açılmaz", () => {
    expect(ids({ type: "general", selection: false }, { readOnly: true })).toEqual([]);
    expect(ids({ type: "general", selection: true }, { readOnly: true })).toEqual([
      "copySelection",
    ]);
  });
});

describe("payKind", () => {
  it("gecikmiş ve bugünkü tekrar tek tık, ileri tarihli erken ödeme", () => {
    expect(payKind(event({ date: "2026-12-01", overdue: true }), TODAY)).toBe("pay");
    expect(payKind(event(), TODAY)).toBe("pay");
    expect(payKind(event({ date: "2026-12-15" }), TODAY)).toBe("early");
  });

  it("olay yok, kart ekstresi ya da ileri tarihli işlem: işaretlenmez", () => {
    expect(payKind(undefined, TODAY)).toBeNull();
    expect(payKind(event({ card: {} as ForecastEvent["card"] }), TODAY)).toBeNull();
    expect(payKind(event({ itemId: "islem:t9" }), TODAY)).toBeNull();
  });
});

describe("findEvent ve resolveTarget", () => {
  const late = event({ nominal: "2026-12-01", date: "2026-12-01", overdue: true });
  const next = event({ nominal: "2027-01-01", date: "2027-01-01" });
  const forecast = {
    overdue: [late],
    days: [
      { date: "2026-12-14", events: [] },
      { date: "2027-01-01", events: [next] },
    ],
  } as unknown as Forecast;

  it("tekrarı gecikmişlerde ya da önümüzdeki günlerde bulur", () => {
    expect(findEvent(forecast, "kira", "2026-12-01")).toBe(late);
    expect(findEvent(forecast, "kira", "2027-01-01")).toBe(next);
    expect(findEvent(forecast, "kira", "2027-02-01")).toBeUndefined();
    expect(findEvent(null, "kira", "2026-12-01")).toBeUndefined();
  });

  it("planlı hedefe olayı ekler; nominal yoksa ya da başka türse dokunmaz", () => {
    const base = { type: "planned", amount: -1, income: false, itemId: "kira" } as const;
    expect(resolveTarget({ ...base, nominal: "2026-12-01" }, forecast)).toMatchObject({
      event: late,
    });
    const noNominal = { ...base };
    expect(resolveTarget(noNominal, forecast)).toBe(noNominal);
    const day: MenuTarget = { type: "day", date: TODAY };
    expect(resolveTarget(day, forecast)).toBe(day);
  });
});

describe("isTextInputType", () => {
  it("metin türleri evet; sayı, tarih, onay kutusu hayır", () => {
    for (const type of ["text", "search", "email", "url", "tel", "password", "TEXT"])
      expect(isTextInputType(type)).toBe(true);
    for (const type of ["number", "date", "checkbox", "radio", "button", "range", "file"])
      expect(isTextInputType(type)).toBe(false);
  });
});
