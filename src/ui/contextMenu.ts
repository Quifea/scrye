/**
 * Selects context menu actions by target and app state. AppContextMenu.tsx renders them.
 * Read-only folders hide write actions and allow opening the editor without saving.
 */
import type { Forecast, ForecastEvent, IsoDate, Kurus } from "@/core";
import type { RuleItem, Transaction } from "@/storage";
import { quickPayable } from "./model";

export type MenuTarget =
  | {
      type: "text";
      /** Whether the field is enabled and writable. */
      editable: boolean;
      /** Whether text is selected. Password fields count as unselected. */
      hasSelection: boolean;
      /** Whether the field is empty. */
      empty: boolean;
    }
  | { type: "tx"; tx: Transaction; amount: Kurus; title?: string }
  | {
      type: "planned";
      amount: Kurus;
      income: boolean;
      /** Forecast event required to mark the occurrence paid. */
      event?: ForecastEvent;
      /** Recurring item ID. Statement rows have no item ID. */
      itemId?: string;
      /**
       * Nominal date used by resolveTarget to look up the unpaid occurrence when the menu opens.
       * Without it or a supplied event, the Mark Paid action is hidden.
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
  /** Destructive action with two-step confirmation. */
  danger?: boolean;
  /** Adds a separator above the action. */
  separated?: boolean;
}

export interface MenuEnv {
  today: IsoDate;
  readOnly: boolean;
  /** Whether the app shell has connected actions after first-run setup. */
  hasActions: boolean;
  /** Whether navigator.clipboard.readText is available. */
  canPaste: boolean;
}

/**
 * Due occurrences use one-click payment. Future ones open the early payment dialog.
 * Card statements and future transactions cannot be marked paid here.
 */
export function payKind(event: ForecastEvent | undefined, today: IsoDate): "pay" | "early" | null {
  if (!event || event.card || event.itemId.startsWith("islem:")) return null;
  return quickPayable(event, today) ? "pay" : "early";
}

/** Finds an overdue or upcoming occurrence in the forecast. */
export function findEvent(
  forecast: Forecast | null,
  itemId: string,
  nominal: IsoDate,
): ForecastEvent | undefined {
  if (!forecast) return undefined;
  const match = (e: ForecastEvent) => e.itemId === itemId && e.nominal === nominal;
  return forecast.overdue.find(match) ?? forecast.days.flatMap((d) => d.events).find(match);
}

/** Finds the forecast event for a planned target, including Ledger rows without one. */
export function resolveTarget<T extends MenuTarget>(target: T, forecast: Forecast | null): T {
  if (target.type !== "planned" || target.event || !target.itemId || !target.nominal) return target;
  const event = findEvent(forecast, target.itemId, target.nominal);
  return event ? { ...target, event } : target;
}

/** Returns menu entries for the target. An empty list suppresses the menu. */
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

/** Input types that support text selection and paste. */
const TEXT_INPUT_TYPES = new Set(["", "text", "search", "email", "url", "tel", "password"]);

/** Checks the lowercased input type for text editing support. */
export function isTextInputType(type: string): boolean {
  return TEXT_INPUT_TYPES.has(type.toLowerCase());
}
