/**
 * Payment pickers show Cash, Card, and Credit. These map to cash, bank, and credit card
 * accounts. New selections use the first account of the matching type in account order.
 * Editing preserves an existing account when its type matches the selected method.
 */
import type { Account, AccountType, PayMethodName, ScryeData } from "@/storage";

/** Templates persist these same values in scrye.yaml. */
export type PayMethod = PayMethodName;

/** Display order. */
export const PAY_METHODS: readonly PayMethod[] = ["cash", "debit", "credit"];

const TYPE_OF: Record<PayMethod, AccountType> = { cash: "cash", debit: "bank", credit: "card" };

export function methodType(method: PayMethod): AccountType {
  return TYPE_OF[method];
}

export function methodOfType(type: AccountType): PayMethod {
  return type === "cash" ? "cash" : type === "bank" ? "debit" : "credit";
}

/** First account of the selected type, or undefined if there is none. */
export function accountForMethod(
  accounts: readonly Account[],
  method: PayMethod,
): string | undefined {
  return accounts.find((a) => a.type === TYPE_OF[method])?.id;
}

/** Methods with accounts, in display order. Quick entry hides the picker with one option. */
export function availableMethods(accounts: readonly Account[]): PayMethod[] {
  return PAY_METHODS.filter((m) => accountForMethod(accounts, m) !== undefined);
}

/**
 * Uses the last manual expense's method if available, then Cash, then the first available
 * method. Returns undefined without accounts so the expense can remain unlinked.
 */
export function defaultMethod(
  data: Pick<ScryeData, "accounts" | "transactions">,
): PayMethod | undefined {
  const available = availableMethods(data.accounts);
  let last: { date: string; accountId: string } | undefined;
  for (const t of data.transactions) {
    if (t.kind !== "expense" || t.itemId || !t.accountId) continue;
    if (!last || t.date > last.date) last = { date: t.date, accountId: t.accountId };
  }
  const lastId = last?.accountId;
  const type = lastId ? data.accounts.find((a) => a.id === lastId)?.type : undefined;
  const fromHistory = type ? methodOfType(type) : undefined;
  if (fromHistory && available.includes(fromHistory)) return fromHistory;
  return available.includes("cash") ? "cash" : available[0];
}

/** Keeps the selected method if its account type is still available. Otherwise uses the default. */
export function resolveMethod(
  data: Pick<ScryeData, "accounts" | "transactions">,
  wanted: PayMethod | undefined,
): PayMethod | undefined {
  if (wanted && accountForMethod(data.accounts, wanted) !== undefined) return wanted;
  return defaultMethod(data);
}

// ---------- Transaction and item dialogs ----------
// These pickers preserve the current account until the payment method changes.

/** Payment method for the account, or undefined if it is absent or deleted. */
export function methodOfAccount(
  accounts: readonly Account[],
  accountId: string | undefined,
): PayMethod | undefined {
  const account = accountId ? accounts.find((a) => a.id === accountId) : undefined;
  return account ? methodOfType(account.type) : undefined;
}

/**
 * Keeps the account if its type matches the selected method. Otherwise returns the first
 * account of the new type, or undefined.
 */
export function accountOnMethod(
  accounts: readonly Account[],
  currentId: string | undefined,
  method: PayMethod,
): string | undefined {
  if (methodOfAccount(accounts, currentId) === method) return currentId;
  return accountForMethod(accounts, method);
}

/**
 * Returns available methods in display order. Hides the picker if no methods exist, or
 * if the only available method already matches the account. An unlinked record can
 * still select a single available method.
 */
export function pickerMethods(
  accounts: readonly Account[],
  accountId: string | undefined,
): PayMethod[] {
  const available = availableMethods(accounts);
  if (available.length === 1 && methodOfAccount(accounts, accountId) === available[0]) return [];
  return available;
}

/**
 * Uses the quick-entry default for new manual expenses. Income and scheduled items prefer
 * the first bank account and otherwise use the same default.
 */
export function initialAccount(
  data: Pick<ScryeData, "accounts" | "transactions">,
  kind: "income" | "expense",
  planned = false,
): string | undefined {
  const bank = accountForMethod(data.accounts, "debit");
  if ((kind === "income" || planned) && bank) return bank;
  const method = defaultMethod(data);
  return method ? accountForMethod(data.accounts, method) : undefined;
}
