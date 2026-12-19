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

describe("menuEntries: text fields", () => {
  const text = (over: Partial<Extract<MenuTarget, { type: "text" }>> = {}): MenuTarget => ({
    type: "text",
    editable: true,
    hasSelection: true,
    empty: false,
    ...over,
  });

  it("Offers Cut, Copy, Paste, and Select All in writable fields", () => {
    expect(ids(text())).toEqual(["cut", "copy", "paste", "selectAll"]);
  });

  it("Disables Cut and Copy without a selection and Select All in empty fields", () => {
    const entries = menuEntries(text({ hasSelection: false, empty: true }), ENV);
    expect(entries.filter((e) => e.disabled).map((e) => e.id)).toEqual([
      "cut",
      "copy",
      "selectAll",
    ]);
  });

  it("Offers Copy and Select All in read-only fields and hides Paste without clipboard access", () => {
    expect(ids(text({ editable: false }))).toEqual(["copy", "selectAll"]);
    expect(ids(text(), { canPaste: false })).toEqual(["cut", "copy", "selectAll"]);
  });

  it("Works before the app shell connects and in read-only folders", () => {
    expect(ids(text(), { hasActions: false, readOnly: true })).toEqual([
      "cut",
      "copy",
      "paste",
      "selectAll",
    ]);
  });
});

describe("menuEntries: rows", () => {
  it("Offers Edit, Copy Amount, and a separate Delete action with confirmation", () => {
    const entries = menuEntries({ type: "tx", tx, amount: -25000 }, ENV);
    expect(entries.map((e) => e.id)).toEqual(["editTx", "copyAmount", "deleteTx"]);
    expect(entries.at(-1)).toMatchObject({ danger: true, separated: true });
  });

  it("Hides delete, mark paid, and add actions in read-only folders", () => {
    const ro = { readOnly: true };
    expect(ids({ type: "tx", tx, amount: -25000 }, ro)).toEqual(["editTx", "copyAmount"]);
    expect(ids({ type: "item", item }, ro)).toEqual(["editItem"]);
    expect(ids({ type: "day", date: TODAY }, ro)).toEqual([]);
    expect(
      ids({ type: "planned", amount: -1, income: false, event: event(), itemId: "kira" }, ro),
    ).toEqual(["editItem", "copyAmount"]);
  });

  it("Marks due items paid in one click and opens the early payment dialog for future items", () => {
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
    // Marking an item paid requires a forecast event.
    expect(ids(planned())).toEqual(["editItem", "copyAmount"]);
  });

  it("Offers only Copy Amount for a statement row", () => {
    const card = event({ itemId: "kart:k1", card: {} as ForecastEvent["card"] });
    expect(ids({ type: "planned", amount: -1, income: false, event: card })).toEqual([
      "copyAmount",
    ]);
  });

  it("Offers to add expenses and income on the selected calendar day", () => {
    expect(ids({ type: "day", date: "2026-12-20" })).toEqual(["addExpense", "addIncome"]);
  });

  it("Offers Edit and Delete for recurring items and disables Edit for invalid items", () => {
    expect(ids({ type: "item", item })).toEqual(["editItem", "deleteItem"]);
    const broken = menuEntries({ type: "item", item, broken: true }, ENV);
    expect(broken[0]).toMatchObject({ id: "editItem", disabled: true });
  });

  it("Hides row menus before the app shell connects", () => {
    expect(ids({ type: "tx", tx, amount: 1 }, { hasActions: false })).toEqual([]);
    expect(ids({ type: "general", selection: false }, { hasActions: false })).toEqual([]);
  });
});

describe("menuEntries: empty space", () => {
  it("Offers add actions and puts Copy first when text is selected", () => {
    expect(ids({ type: "general", selection: false })).toEqual(["addExpense", "addIncome"]);
    const entries = menuEntries({ type: "general", selection: true }, ENV);
    expect(entries.map((e) => e.id)).toEqual(["copySelection", "addExpense", "addIncome"]);
    expect(entries[1]).toMatchObject({ separated: true });
  });

  it("Hides the menu in a read-only folder without a selection", () => {
    expect(ids({ type: "general", selection: false }, { readOnly: true })).toEqual([]);
    expect(ids({ type: "general", selection: true }, { readOnly: true })).toEqual([
      "copySelection",
    ]);
  });
});

describe("payKind", () => {
  it("Marks overdue and due items in one click and prompts for early payment", () => {
    expect(payKind(event({ date: "2026-12-01", overdue: true }), TODAY)).toBe("pay");
    expect(payKind(event(), TODAY)).toBe("pay");
    expect(payKind(event({ date: "2026-12-15" }), TODAY)).toBe("early");
  });

  it("Skips missing events, card statements, and future transactions", () => {
    expect(payKind(undefined, TODAY)).toBeNull();
    expect(payKind(event({ card: {} as ForecastEvent["card"] }), TODAY)).toBeNull();
    expect(payKind(event({ itemId: "islem:t9" }), TODAY)).toBeNull();
  });
});

describe("findEvent and resolveTarget", () => {
  const late = event({ nominal: "2026-12-01", date: "2026-12-01", overdue: true });
  const next = event({ nominal: "2027-01-01", date: "2027-01-01" });
  const forecast = {
    overdue: [late],
    days: [
      { date: "2026-12-14", events: [] },
      { date: "2027-01-01", events: [next] },
    ],
  } as unknown as Forecast;

  it("Finds an occurrence among overdue or upcoming events", () => {
    expect(findEvent(forecast, "kira", "2026-12-01")).toBe(late);
    expect(findEvent(forecast, "kira", "2027-01-01")).toBe(next);
    expect(findEvent(forecast, "kira", "2027-02-01")).toBeUndefined();
    expect(findEvent(null, "kira", "2026-12-01")).toBeUndefined();
  });

  it("Adds the event only to a planned target with a nominal date", () => {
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
  it("Accepts text inputs and excludes number, date, and checkbox inputs", () => {
    for (const type of ["text", "search", "email", "url", "tel", "password", "TEXT"])
      expect(isTextInputType(type)).toBe(true);
    for (const type of ["number", "date", "checkbox", "radio", "button", "range", "file"])
      expect(isTextInputType(type)).toBe(false);
  });
});
