/**
 * The application uses a shared Base UI context menu. Capture determines whether the target is a
 * text field or background, then rows report their targets during bubbling. The innermost row wins.
 * Shift+F10 and the Menu key open it beside the focused element. In development, Shift+right-click
 * opens the WebView menu.
 */
import { createContext, Fragment, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import { toast } from "sonner";
import {
  Check,
  CircleMinus,
  CirclePlus,
  ClipboardPaste,
  Copy,
  Pencil,
  Repeat,
  Scissors,
  TextCursorInput,
  Trash,
} from "lucide-react";
import type { Forecast, ForecastEvent, IsoDate } from "@/core";
import type { RuleItem, ScryeData, Transaction } from "@/storage";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { useT } from "@/i18n/react";
import {
  isTextInputType,
  menuEntries,
  resolveTarget,
  type MenuActionId,
  type MenuEntry,
  type MenuTarget,
} from "./contextMenu";
import type { ItemDraft } from "./ItemDialog";
import { amountInput } from "./model";
import type { TxDraft } from "./TxDialogs";

/** Row actions supplied by Shell. */
export interface RowActions {
  data: ScryeData;
  today: IsoDate;
  forecast: Forecast | null;
  setTx: (draft: TxDraft | null) => void;
  setItem: (draft: ItemDraft | null) => void;
  deleteTx: (tx: Transaction) => Promise<boolean>;
  deleteItem: (item: RuleItem) => Promise<boolean>;
  pay: (events: ForecastEvent[]) => unknown;
}

/** The target reported by a row. Call `close` before opening another dialog. */
export type RowTarget = MenuTarget & { close?: () => void };

interface MenuApi {
  claim: (target: RowTarget) => void;
  register: (actions: RowActions | null) => void;
}

const MenuContext = createContext<MenuApi | null>(null);

const NOOP = () => {};

/**
 * Builds a context-menu handler for the row. The event continues bubbling.
 */
export function useRowMenu(): (target: RowTarget) => (e: MouseEvent) => void {
  const api = useContext(MenuContext);
  return (target) => (api ? () => api.claim(target) : NOOP);
}

/** Connects Shell's row actions to the menu for the lifetime of Shell. */
export function RowActionsBridge(props: RowActions) {
  const api = useContext(MenuContext);
  useEffect(() => {
    api?.register(props);
  });
  useEffect(() => () => api?.register(null), [api]);
  return null;
}

/**
 * Suppress the native menu during capture, including inside portals, while allowing the event to
 * reach the application menu.
 */
export function blockNativeContextMenu(): void {
  window.addEventListener(
    "contextmenu",
    (e) => {
      if (import.meta.env.DEV && e.shiftKey) return;
      e.preventDefault();
    },
    { capture: true },
  );
}

type TextField = HTMLInputElement | HTMLTextAreaElement;

interface FieldState {
  el: TextField;
  start: number;
  end: number;
}

function textFieldOf(el: Element | null): TextField | null {
  const field = el?.closest("input, textarea");
  if (field instanceof HTMLTextAreaElement) return field;
  if (field instanceof HTMLInputElement && isTextInputType(field.type)) return field;
  return null;
}

/** Copy through the Clipboard API, with a hidden field and `copy` as a fallback. */
async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement("textarea");
    box.value = text;
    box.style.position = "fixed";
    box.style.opacity = "0";
    document.body.append(box);
    box.select();
    const ok = document.execCommand("copy");
    box.remove();
    return ok;
  }
}

const CAN_PASTE = typeof navigator !== "undefined" && !!navigator.clipboard?.readText;

interface OpenMenu {
  target: RowTarget;
  entries: MenuEntry[];
  /** Anchor keyboard opens to the focused element and mouse opens to the pointer. */
  anchor?: Element;
}

export function AppContextMenu({ children }: { children: ReactNode }) {
  const t = useT();
  const s = t.sagtik;
  const pending = useRef<RowTarget | null>(null);
  const actions = useRef<RowActions | null>(null);
  const field = useRef<FieldState | null>(null);
  const selection = useRef("");
  const keyboardAnchor = useRef<Element | null>(null);
  // Restore focus to the field or keyboard target unless the action opens a dialog, which takes
  // focus itself.
  const returnFocus = useRef<HTMLElement | null>(null);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const api = useMemo<MenuApi>(
    () => ({
      claim: (target) => {
        // Text fields take priority, followed by the innermost row.
        const cur = pending.current;
        if (!cur || cur.type === "general") pending.current = target;
      },
      register: (a) => {
        actions.current = a;
      },
    }),
    [],
  );

  const onCapture = (e: MouseEvent) => {
    if (import.meta.env.DEV && e.shiftKey) {
      // Let the WebView handle the developer shortcut.
      e.stopPropagation();
      return;
    }
    const target = e.target instanceof Element ? e.target : null;
    // WebView2 sends keyboard context-menu events with `button` set to -1.
    const keyboard = e.button !== 2;
    keyboardAnchor.current = keyboard ? target : null;
    const box = textFieldOf(target);
    if (box) {
      const start = box.selectionStart ?? 0;
      const end = box.selectionEnd ?? start;
      field.current = { el: box, start, end };
      returnFocus.current = box;
      pending.current = {
        type: "text",
        editable: !box.readOnly && !box.disabled,
        hasSelection: end > start && box.type !== "password",
        empty: box.value === "",
      };
      return;
    }
    field.current = null;
    returnFocus.current = keyboard && target instanceof HTMLElement ? target : null;
    selection.current = window.getSelection()?.toString().trim() ?? "";
    pending.current = { type: "general", selection: selection.current !== "" };
  };

  const onOpenChange = (next: boolean) => {
    if (!next) {
      setOpen(false);
      return;
    }
    const a = actions.current;
    const target = pending.current && resolveTarget(pending.current, a?.forecast ?? null);
    pending.current = null;
    if (!target) return;
    const entries = menuEntries(target, {
      today: a?.today ?? "",
      readOnly: a?.data.readOnly ?? false,
      hasActions: a !== null,
      canPaste: CAN_PASTE,
    });
    if (entries.length === 0) return;
    setMenu({ target, entries, anchor: keyboardAnchor.current ?? undefined });
    setConfirming(false);
    setOpen(true);
  };

  /** Restore field focus and the saved selection. `execCommand` preserves undo history. */
  const withField = (fn: (el: TextField) => void) => {
    const f = field.current;
    if (!f || !f.el.isConnected) return;
    f.el.focus();
    try {
      f.el.setSelectionRange(f.start, f.end);
    } catch {
      // Leave the caret in place for inputs that lack selection support.
    }
    fn(f.el);
  };

  const copy = async (text: string) => {
    if (await writeClipboard(text)) toast.success(s.copied);
    else toast.error(s.copyFailed);
  };

  const act = (entry: MenuEntry) => {
    const a = actions.current;
    const target = menu?.target;
    if (!target) return;
    const dialog = () => {
      returnFocus.current = null;
      target.close?.();
    };
    const id: MenuActionId = entry.id;
    switch (id) {
      case "cut":
      case "copy":
        withField((el) => {
          if (document.execCommand(id)) return;
          const f = field.current!;
          void writeClipboard(el.value.slice(f.start, f.end)).then((ok) => {
            if (ok && id === "cut") document.execCommand("delete");
          });
        });
        return;
      case "paste":
        void navigator.clipboard.readText().then(
          (text) => withField(() => document.execCommand("insertText", false, text)),
          () => toast.error(s.pasteFailed),
        );
        return;
      case "selectAll":
        withField((el) => el.select());
        return;
      case "copySelection":
        void copy(selection.current);
        return;
      case "copyAmount":
        if (target.type === "tx" || target.type === "planned")
          void copy(amountInput(Math.abs(target.amount)));
        return;
    }
    if (!a) return;
    switch (id) {
      case "editTx":
        if (target.type !== "tx") return;
        dialog();
        a.setTx({ mode: "edit", tx: target.tx });
        return;
      case "deleteTx":
        if (target.type === "tx") void a.deleteTx(target.tx);
        return;
      case "pay":
        if (target.type === "planned" && target.event) void a.pay([target.event]);
        return;
      case "payEarly":
        if (target.type !== "planned" || !target.event) return;
        dialog();
        a.setTx({ mode: "pay", event: target.event });
        return;
      case "editItem": {
        const item =
          target.type === "item"
            ? target.item
            : target.type === "planned"
              ? a.data.items.find((i) => i.id === target.itemId)
              : undefined;
        if (!item) return;
        dialog();
        a.setItem({ mode: "edit", item });
        return;
      }
      case "deleteItem":
        if (target.type === "item") void a.deleteItem(target.item);
        return;
      case "addExpense":
      case "addIncome":
        dialog();
        a.setTx({
          mode: "new",
          kind: id === "addIncome" ? "income" : "expense",
          date: target.type === "day" ? target.date : a.today,
        });
        return;
    }
  };

  const income = menu?.target.type === "planned" && menu.target.income;
  const onDay = menu?.target.type === "day";
  const items: Record<MenuActionId, { label: string; icon: ReactNode; shortcut?: string }> = {
    cut: { label: s.cut, icon: <Scissors />, shortcut: "Ctrl X" },
    copy: { label: s.copy, icon: <Copy />, shortcut: "Ctrl C" },
    paste: { label: s.paste, icon: <ClipboardPaste />, shortcut: "Ctrl V" },
    selectAll: { label: s.selectAll, icon: <TextCursorInput />, shortcut: "Ctrl A" },
    copySelection: { label: s.copy, icon: <Copy />, shortcut: "Ctrl C" },
    editTx: { label: s.editTx, icon: <Pencil /> },
    deleteTx: { label: confirming ? s.confirmDelete : s.deleteTx, icon: <Trash /> },
    pay: { label: s.pay(!!income), icon: <Check /> },
    payEarly: { label: s.payEarly(!!income), icon: <Check /> },
    editItem: {
      label: menu?.target.type === "item" ? s.editRecurring : s.editItem,
      icon: menu?.target.type === "item" ? <Pencil /> : <Repeat />,
    },
    deleteItem: { label: confirming ? s.confirmDelete : s.deleteItem, icon: <Trash /> },
    copyAmount: { label: s.copyAmount, icon: <Copy /> },
    addExpense: { label: onDay ? s.addExpenseOn : s.addExpense, icon: <CircleMinus /> },
    addIncome: { label: onDay ? s.addIncomeOn : s.addIncome, icon: <CirclePlus /> },
  };
  const target = menu?.target;
  const title =
    target?.type === "tx" || target?.type === "planned" || target?.type === "day"
      ? target.title
      : target?.type === "item"
        ? target.item.name
        : undefined;

  return (
    <MenuContext.Provider value={api}>
      <ContextMenu open={open} onOpenChange={onOpenChange}>
        <ContextMenuTrigger className="contents" onContextMenuCapture={onCapture}>
          {children}
        </ContextMenuTrigger>
        {menu && (
          <ContextMenuContent
            anchor={menu.anchor}
            aria-label={title ?? s.label}
            finalFocus={() => returnFocus.current ?? false}
            data-testid="context-menu"
          >
            {title && <ContextMenuLabel>{title}</ContextMenuLabel>}
            {menu.entries.map((entry, i) => {
              const item = items[entry.id];
              // Keep the menu open for delete confirmation.
              const confirmStep = entry.danger && !confirming;
              return (
                <Fragment key={entry.id}>
                  {entry.separated && i > 0 && <ContextMenuSeparator />}
                  <ContextMenuItem
                    disabled={entry.disabled}
                    variant={entry.danger ? "destructive" : "default"}
                    closeOnClick={!confirmStep}
                    onClick={() => (confirmStep ? setConfirming(true) : act(entry))}
                    data-testid={`cm-${entry.id}`}
                  >
                    {item.icon}
                    {item.label}
                    {item.shortcut && <ContextMenuShortcut>{item.shortcut}</ContextMenuShortcut>}
                  </ContextMenuItem>
                </Fragment>
              );
            })}
          </ContextMenuContent>
        )}
      </ContextMenu>
    </MenuContext.Provider>
  );
}
