import { describe, expect, it } from "vitest";
import type { Account, Transaction } from "@/storage";
import {
  accountForMethod,
  availableMethods,
  defaultMethod,
  methodOfType,
  methodType,
  PAY_METHODS,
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

describe("ödeme yolu → hesap türü", () => {
  it("Nakit nakit, Kart banka, Kredi kredi kartı hesabıdır; iki yönlü", () => {
    expect(PAY_METHODS.map(methodType)).toEqual(["cash", "bank", "card"]);
    for (const m of PAY_METHODS) expect(methodOfType(methodType(m))).toBe(m);
  });
});

describe("accountForMethod", () => {
  it("türün listedeki ilk hesabını seçer", () => {
    const accounts = [NAKIT, ORTAK, MAAS, KREDI];
    expect(accountForMethod(accounts, "cash")).toBe("nakit");
    expect(accountForMethod(accounts, "debit")).toBe("ortak");
    expect(accountForMethod(accounts, "credit")).toBe("kredi");
  });

  it("o türde hesap yoksa undefined", () => {
    expect(accountForMethod([NAKIT], "credit")).toBeUndefined();
    expect(accountForMethod([], "cash")).toBeUndefined();
  });
});

describe("availableMethods", () => {
  it("yalnız hesabı olan yollar, ekran sırasıyla", () => {
    expect(availableMethods([KREDI, MAAS, NAKIT])).toEqual(["cash", "debit", "credit"]);
    expect(availableMethods([MAAS, ORTAK])).toEqual(["debit"]);
    expect(availableMethods([])).toEqual([]);
  });
});

describe("defaultMethod", () => {
  const accounts = [NAKIT, MAAS, KREDI];

  it("geçmiş yoksa Nakit", () => {
    expect(defaultMethod({ accounts, transactions: [] })).toBe("cash");
  });

  it("son elle yazılan giderin hesap türünü alır", () => {
    const transactions = [tx("2026-12-01", "nakit"), tx("2026-12-05", "kredi")];
    expect(defaultMethod({ accounts, transactions })).toBe("credit");
  });

  it("planlı kalem ödemesini, geliri ve hesapsız kaydı atlar", () => {
    const transactions = [
      tx("2026-12-01", "maas"),
      tx("2026-12-05", "kredi", { itemId: "kira" }),
      tx("2026-12-06", "nakit", { kind: "income" }),
      tx("2026-12-07", undefined),
    ];
    expect(defaultMethod({ accounts, transactions })).toBe("debit");
  });

  it("son hesap silinmişse ya da türü artık yoksa Nakit'e döner", () => {
    const transactions = [tx("2026-12-05", "silinen")];
    expect(defaultMethod({ accounts, transactions })).toBe("cash");
    const onlyCard = [tx("2026-12-05", "kredi")];
    expect(defaultMethod({ accounts: [NAKIT, MAAS], transactions: onlyCard })).toBe("cash");
  });

  it("nakit hesabı yoksa ilk mümkün yol; hiç hesap yoksa undefined", () => {
    expect(defaultMethod({ accounts: [KREDI, MAAS], transactions: [] })).toBe("debit");
    expect(defaultMethod({ accounts: [], transactions: [] })).toBeUndefined();
  });
});

describe("resolveMethod", () => {
  const data = { accounts: [NAKIT, MAAS], transactions: [] };

  it("seçili yol hâlâ mümkünse korunur", () => {
    expect(resolveMethod(data, "debit")).toBe("debit");
  });

  it("hesabı kalmayan yol varsayılana döner", () => {
    expect(resolveMethod(data, "credit")).toBe("cash");
    expect(resolveMethod(data, undefined)).toBe("cash");
  });
});
