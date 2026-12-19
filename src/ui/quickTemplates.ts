/**
 * Suggests quick-entry templates for frequent expenses grouped by note, amount, category,
 * and payment method. Excludes scheduled payments and installment purchases.
 */
import type { IsoDate, Kurus } from "@/core";
import { addDays } from "@/core";
import type { Account, Transaction } from "@/storage";
import { methodOfType, type PayMethod } from "./payMethod";

export interface TemplateLike {
  name: string;
  amount: Kurus;
  category?: string;
  method?: PayMethod;
}

export interface TemplateSuggestion extends TemplateLike {
  /** Occurrence count in the lookback window. */
  count: number;
  /** Most recent usage date in the lookback window. */
  last: IsoDate;
}

/** Trimmed text, or undefined when empty. */
function trimmed(text: string | undefined): string | undefined {
  const value = text?.trim() ?? "";
  return value === "" ? undefined : value;
}

/** Key component normalized by trimming, collapsing spaces, and Turkish case folding. */
function normalized(text: string | undefined): string {
  return (text ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("tr");
}

/** Key combining note, amount, category, and method. Absent fields are empty. */
export function templateKey(t: TemplateLike): string {
  return [normalized(t.name), String(t.amount), normalized(t.category), t.method ?? ""].join("|");
}

interface Group extends TemplateSuggestion {
  key: string;
}

export function suggestTemplates(
  transactions: readonly Transaction[],
  accounts: readonly Account[],
  today: IsoDate,
  options?: {
    days?: number;
    minCount?: number;
    max?: number;
    exclude?: readonly TemplateLike[];
  },
): TemplateSuggestion[] {
  const days = options?.days ?? 90;
  const minCount = options?.minCount ?? 2;
  const max = options?.max ?? 4;
  const excluded = new Set((options?.exclude ?? []).map(templateKey));

  // Includes today and the preceding days - 1 dates.
  const start = addDays(today, -(days - 1));
  const groups = new Map<string, Group>();

  for (const t of transactions) {
    if (t.kind !== "expense" || t.itemId) continue;
    if ((t.installments ?? 1) >= 2) continue;
    if (t.date < start || t.date > today) continue;
    const name = trimmed(t.note);
    if (!name) continue;

    const category = trimmed(t.category);
    const account = t.accountId ? accounts.find((a) => a.id === t.accountId) : undefined;
    const method = account ? methodOfType(account.type) : undefined;
    const key = templateKey({ name, amount: t.amount, category, method });
    const group = groups.get(key);

    if (!group) {
      groups.set(key, { key, name, amount: t.amount, category, method, count: 1, last: t.date });
      continue;
    }
    group.count++;
    // Use the latest transaction's note and category. The later entry wins date ties.
    if (t.date >= group.last) {
      group.last = t.date;
      group.name = name;
      group.category = category;
      group.method = method;
    }
  }

  return [...groups.values()]
    .filter((g) => g.count >= minCount && !excluded.has(g.key))
    .sort(
      (a, b) =>
        b.count - a.count ||
        (a.last < b.last ? 1 : a.last > b.last ? -1 : 0) ||
        a.name.localeCompare(b.name, "tr"),
    )
    .slice(0, max)
    .map((g) => ({
      name: g.name,
      amount: g.amount,
      category: g.category,
      method: g.method,
      count: g.count,
      last: g.last,
    }));
}
