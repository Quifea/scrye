import { describe, expect, it } from "vitest";
import type { Account, Transaction } from "@/storage";
import {
  accountForMethod,
  accountOnMethod,
  availableMethods,
  defaultMethod,
  initialAccount,
  methodOfAccount,
  methodOfType,
  methodType,
  PAY_METHODS,
  pickerMethods,
  resolveMethod,
} from "./payMethod";

const NAKIT: Account = { id: "nakit", name: "Nakit", type: "cash" };
const MAAS: Account = { id: "maas", name: "Maaş hesabı", type: "bank" };
const ORTAK: Account = { id: "ortak", name: "Ortak hesap", type: "bank" };
const KREDI: Account = { id: "kredi", name: "Bonus", type: "card", statementDay: 10, dueDay: 20 };

function tx(
  date: string,
  accountId: string | undefined,
  extra: Partial<Transaction> = {},
): Transaction {
  return {
    id: `${date}-${accountId ?? "yok"}`,
    date,
    kind: "expense",
    amount: 100,
    accountId,
    ...extra,
  };
}

describe("Payment methods and account types", () => {
  it("Maps Cash to cash, Card to bank, and Credit to card in both directions", () => {
    expect(PAY_METHODS.map(methodType)).toEqual(["cash", "bank", "card"]);
    for (const m of PAY_METHODS) expect(methodOfType(methodType(m))).toBe(m);
  });
});

describe("accountForMethod", () => {
  it("Picks the first account of the requested type", () => {
    const accounts = [NAKIT, ORTAK, MAAS, KREDI];
    expect(accountForMethod(accounts, "cash")).toBe("nakit");
    expect(accountForMethod(accounts, "debit")).toBe("ortak");
    expect(accountForMethod(accounts, "credit")).toBe("kredi");
  });

  it("Returns undefined without an account of that type", () => {
    expect(accountForMethod([NAKIT], "credit")).toBeUndefined();
    expect(accountForMethod([], "cash")).toBeUndefined();
  });
});

describe("availableMethods", () => {
  it("Lists only methods with accounts in display order", () => {
    expect(availableMethods([KREDI, MAAS, NAKIT])).toEqual(["cash", "debit", "credit"]);
    expect(availableMethods([MAAS, ORTAK])).toEqual(["debit"]);
    expect(availableMethods([])).toEqual([]);
  });
});

describe("defaultMethod", () => {
  const accounts = [NAKIT, MAAS, KREDI];

  it("Defaults to Cash without history", () => {
    expect(defaultMethod({ accounts, transactions: [] })).toBe("cash");
  });

  it("Uses the most recent manual expense's account type", () => {
    const transactions = [tx("2026-12-01", "nakit"), tx("2026-12-05", "kredi")];
    expect(defaultMethod({ accounts, transactions })).toBe("credit");
  });

  it("Skips scheduled payments, income, and entries without an account", () => {
    const transactions = [
      tx("2026-12-01", "maas"),
      tx("2026-12-05", "kredi", { itemId: "kira" }),
      tx("2026-12-06", "nakit", { kind: "income" }),
      tx("2026-12-07", undefined),
    ];
    expect(defaultMethod({ accounts, transactions })).toBe("debit");
  });

  it("Falls back to Cash when the last account or its type is unavailable", () => {
    const transactions = [tx("2026-12-05", "silinen")];
    expect(defaultMethod({ accounts, transactions })).toBe("cash");
    const onlyCard = [tx("2026-12-05", "kredi")];
    expect(defaultMethod({ accounts: [NAKIT, MAAS], transactions: onlyCard })).toBe("cash");
  });

  it("Uses the first available method without Cash and undefined without accounts", () => {
    expect(defaultMethod({ accounts: [KREDI, MAAS], transactions: [] })).toBe("debit");
    expect(defaultMethod({ accounts: [], transactions: [] })).toBeUndefined();
  });
});

describe("resolveMethod", () => {
  const data = { accounts: [NAKIT, MAAS], transactions: [] };

  it("Keeps the selected method when it is still available", () => {
    expect(resolveMethod(data, "debit")).toBe("debit");
  });

  it("Falls back to the default when a method loses its accounts", () => {
    expect(resolveMethod(data, "credit")).toBe("cash");
    expect(resolveMethod(data, undefined)).toBe("cash");
  });
});

describe("Dialog payment picker", () => {
  const accounts = [NAKIT, MAAS, ORTAK, KREDI];

  it("Derives the method from the account type and skips missing accounts", () => {
    expect(methodOfAccount(accounts, "ortak")).toBe("debit");
    expect(methodOfAccount(accounts, "kredi")).toBe("credit");
    expect(methodOfAccount(accounts, undefined)).toBeUndefined();
    expect(methodOfAccount(accounts, "silinen")).toBeUndefined();
  });

  it("Keeps the existing account when it matches the selected method", () => {
    expect(accountOnMethod(accounts, "ortak", "debit")).toBe("ortak");
    expect(accountOnMethod(accounts, "kredi", "credit")).toBe("kredi");
  });

  it("Uses the first account of a new method or undefined if none exist", () => {
    expect(accountOnMethod(accounts, "ortak", "cash")).toBe("nakit");
    expect(accountOnMethod(accounts, "nakit", "debit")).toBe("maas");
    expect(accountOnMethod(accounts, undefined, "credit")).toBe("kredi");
    expect(accountOnMethod(accounts, "silinen", "debit")).toBe("maas");
    expect(accountOnMethod([NAKIT], "nakit", "credit")).toBeUndefined();
  });

  it("Hides methods without accounts and hides the picker when none remain", () => {
    expect(pickerMethods(accounts, "maas")).toEqual(["cash", "debit", "credit"]);
    expect(pickerMethods([NAKIT, KREDI], "nakit")).toEqual(["cash", "credit"]);
    expect(pickerMethods([], undefined)).toEqual([]);
  });

  it("Hides a single method when already selected and shows it for unlinked records", () => {
    expect(pickerMethods([MAAS, ORTAK], "ortak")).toEqual([]);
    expect(pickerMethods([MAAS], undefined)).toEqual(["debit"]);
    expect(pickerMethods([MAAS], "silinen")).toEqual(["debit"]);
  });

  it("Uses the quick-entry default account for manual expenses", () => {
    expect(initialAccount({ accounts, transactions: [] }, "expense")).toBe("nakit");
    const transactions = [tx("2026-12-05", "kredi")];
    expect(initialAccount({ accounts, transactions }, "expense")).toBe("kredi");
  });

  it("Prefers the first bank account for income and planned items, with the usual fallback", () => {
    expect(initialAccount({ accounts, transactions: [] }, "income")).toBe("maas");
    expect(initialAccount({ accounts, transactions: [] }, "expense", true)).toBe("maas");
    expect(initialAccount({ accounts: [KREDI, NAKIT], transactions: [] }, "income")).toBe("nakit");
    expect(initialAccount({ accounts: [], transactions: [] }, "income")).toBeUndefined();
  });
});
