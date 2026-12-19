import { describe, expect, it } from "vitest";
import type { IsoDate } from "@/core";
import type { Account, Transaction } from "@/storage";
import { suggestTemplates, templateKey } from "./quickTemplates";

const NAKIT: Account = { id: "nakit", name: "Nakit", type: "cash" };
const BANKA: Account = { id: "banka", name: "Banka", type: "bank" };
const KREDI: Account = { id: "kredi", name: "Kredi", type: "card" };
const HESAPLAR = [NAKIT, BANKA, KREDI];
const BUGUN = "2026-06-30";

let sira = 0;

function tx(
  date: IsoDate,
  note: string | undefined,
  extra: Partial<Transaction> = {},
): Transaction {
  sira += 1;
  return {
    id: `tx-${sira}`,
    date,
    kind: "expense",
    amount: 9000,
    accountId: "nakit",
    ...(note === undefined ? {} : { note }),
    ...extra,
  };
}

/** Creates repeated transactions with the same date and note. */
function tekrar(date: IsoDate, note: string, adet: number, extra: Partial<Transaction> = {}) {
  return Array.from({ length: adet }, () => tx(date, note, extra));
}

describe("templateKey", () => {
  it("Combines note, amount, category, and method with empty slots for missing values", () => {
    expect(templateKey({ name: "Kahve", amount: 9000 })).toBe("kahve|9000||");
    expect(templateKey({ name: "Kahve", amount: 9000, category: "Yeme", method: "credit" })).toBe(
      "kahve|9000|yeme|credit",
    );
  });

  it("Trims, collapses internal whitespace, and uses Turkish lowercase", () => {
    expect(templateKey({ name: "  Kahve   Dükkanı  ", amount: 9000 })).toBe("kahve dükkanı|9000||");
    expect(templateKey({ name: "KAHVE", amount: 9000 })).toBe("kahve|9000||");
    expect(templateKey({ name: "İSTANBUL", amount: 9000 })).toBe("istanbul|9000||");
    expect(templateKey({ name: "Iğdır", amount: 9000 })).toBe("ığdır|9000||");
    expect(templateKey({ name: "  Yeme   İçme ", amount: 9000, category: "  Yeme   İçme " })).toBe(
      "yeme içme|9000|yeme içme|",
    );
  });

  it("Distinguishes different amounts and payment methods", () => {
    const a = templateKey({ name: "Kahve", amount: 9000 });
    expect(templateKey({ name: "Kahve", amount: 10000 })).not.toBe(a);
    expect(templateKey({ name: "Kahve", amount: 9000, method: "cash" })).not.toBe(a);
  });
});

describe("suggestTemplates: lookback window", () => {
  it("Includes day 90 and excludes day 91 and future dates", () => {
    const txs = [
      tx("2026-04-02", "Sınır"),
      tx(BUGUN, "Sınır"),
      ...tekrar("2026-04-01", "Eski", 5),
      ...tekrar("2026-07-01", "Gelecek", 5),
    ];
    expect(suggestTemplates(txs, HESAPLAR, BUGUN)).toMatchObject([
      { name: "Sınır", count: 2, last: BUGUN },
    ]);
  });

  it("Supports a custom lookback period", () => {
    const txs = [...tekrar("2026-06-24", "Yedi", 2), ...tekrar("2026-06-23", "Sekiz", 5)];
    expect(suggestTemplates(txs, HESAPLAR, BUGUN, { days: 7 })).toMatchObject([
      { name: "Yedi", count: 2 },
    ]);
  });

  it("Returns an empty list without transactions", () => {
    expect(suggestTemplates([], HESAPLAR, BUGUN)).toEqual([]);
  });
});

describe("suggestTemplates: excluded transactions", () => {
  it("Skips income, scheduled payments, installment purchases, and entries without notes", () => {
    const txs = [
      ...tekrar("2026-06-10", "Gelir", 2, { kind: "income" }),
      ...tekrar("2026-06-10", "Planlı", 2, { itemId: "kira" }),
      ...tekrar("2026-06-10", "Taksitli", 2, { installments: 2 }),
      ...tekrar("2026-06-10", "ÇokTaksit", 2, { installments: 12 }),
      ...tekrar("2026-06-10", "", 2),
      ...tekrar("2026-06-10", "   ", 2),
    ];
    expect(suggestTemplates(txs, HESAPLAR, BUGUN)).toEqual([]);
  });

  it("Includes single-installment purchases", () => {
    const txs = tekrar("2026-06-10", "TekTaksit", 2, { installments: 1 });
    expect(suggestTemplates(txs, HESAPLAR, BUGUN)).toMatchObject([{ name: "TekTaksit", count: 2 }]);
  });
});

describe("suggestTemplates: grouping", () => {
  it("Groups case and whitespace variants, including Turkish dotted and dotless i", () => {
    const txs = [
      tx("2026-06-01", "KAHVE"),
      tx("2026-06-05", "kahve"),
      tx("2026-06-08", "  Kahve  "),
      tx("2026-06-02", "Iğdır"),
      tx("2026-06-03", "ığdır"),
      tx("2026-06-04", "Kahve  Dükkanı"),
      tx("2026-06-06", "kahve dükkanı"),
    ];
    expect(suggestTemplates(txs, HESAPLAR, BUGUN)).toMatchObject([
      { name: "Kahve", count: 3, last: "2026-06-08" },
      { name: "kahve dükkanı", count: 2, last: "2026-06-06" },
      { name: "ığdır", count: 2, last: "2026-06-03" },
    ]);
  });

  it("Separates different amounts or categories", () => {
    const txs = [
      ...tekrar("2026-06-10", "Kahve", 2),
      ...tekrar("2026-06-10", "Kahve", 2, { amount: 12000 }),
      ...tekrar("2026-06-10", "Çay", 2, { category: "Yeme" }),
      ...tekrar("2026-06-10", "Çay", 2, { category: "İçme" }),
      ...tekrar("2026-06-10", "Çay", 2, { category: "  yeme  " }),
    ];
    const list = suggestTemplates(txs, HESAPLAR, BUGUN);
    expect(list).toHaveLength(4);
    const cay = list.filter((t) => t.name === "Çay");
    expect(cay).toHaveLength(2);
    // Both spellings share a group, whose label uses the latest trimmed note.
    expect(cay.find((t) => t.count === 4)?.category).toBe("yeme");
  });

  it("Separates payment methods and leaves the method unset for missing accounts", () => {
    const txs = [
      ...tekrar("2026-06-02", "Bahşiş", 2, { accountId: "nakit" }),
      ...tekrar("2026-06-04", "Bahşiş", 2, { accountId: "banka" }),
      ...tekrar("2026-06-06", "Bahşiş", 2, { accountId: "kredi" }),
      tx("2026-06-08", "Bahşiş", { accountId: "silinmiş" }),
      tx("2026-06-09", "Bahşiş", { accountId: undefined }),
    ];
    const list = suggestTemplates(txs, HESAPLAR, BUGUN);
    expect(list.map((t) => [t.method, t.count])).toEqual([
      [undefined, 2],
      ["credit", 2],
      ["debit", 2],
      ["cash", 2],
    ]);
  });

  it("Groups transactions without methods when there are no accounts", () => {
    const txs = [
      ...tekrar("2026-06-02", "Nakit", 2, { accountId: "nakit" }),
      ...tekrar("2026-06-04", "Nakit", 2, { accountId: "kredi" }),
    ];
    expect(suggestTemplates(txs, [], BUGUN)).toMatchObject([
      { name: "Nakit", method: undefined, count: 4 },
    ]);
  });

  it("Uses the most recent name and category and breaks date ties by input order", () => {
    const txs = [
      tx("2026-06-01", "kahve", { category: "yeme" }),
      tx("2026-06-10", "  KAHVE ", { category: "  Yeme  " }),
    ];
    expect(suggestTemplates(txs, HESAPLAR, BUGUN)).toMatchObject([
      { name: "KAHVE", category: "Yeme", last: "2026-06-10", count: 2 },
    ]);

    const esit = [tx("2026-06-10", "kahve"), tx("2026-06-10", "Kahve")];
    expect(suggestTemplates(esit, HESAPLAR, BUGUN)).toMatchObject([{ name: "Kahve" }]);
    expect(suggestTemplates(esit.toReversed(), HESAPLAR, BUGUN)).toMatchObject([{ name: "kahve" }]);
  });

  it("Groups transactions with no category under an empty category", () => {
    const txs = [
      ...tekrar("2026-06-10", "Su", 2, { category: undefined }),
      ...tekrar("2026-06-11", "Su", 2, { category: "   " }),
    ];
    expect(suggestTemplates(txs, HESAPLAR, BUGUN)).toMatchObject([
      { name: "Su", category: undefined, count: 4 },
    ]);
  });
});

describe("suggestTemplates: options", () => {
  it("Defaults minCount to two and drops groups below it", () => {
    const txs = [...tekrar("2026-06-10", "Tek", 1), ...tekrar("2026-06-11", "İki", 2)];
    expect(suggestTemplates(txs, HESAPLAR, BUGUN)).toMatchObject([{ name: "İki", count: 2 }]);
    expect(suggestTemplates(txs, HESAPLAR, BUGUN, { minCount: 3 })).toEqual([]);
  });

  it("Defaults max to four and returns up to that many suggestions", () => {
    const txs = ["A", "B", "C", "D", "E", "F"].flatMap((name) => tekrar("2026-06-10", name, 2));
    expect(suggestTemplates(txs, HESAPLAR, BUGUN).map((t) => t.name)).toEqual(["A", "B", "C", "D"]);
    expect(suggestTemplates(txs, HESAPLAR, BUGUN, { max: 2 }).map((t) => t.name)).toEqual([
      "A",
      "B",
    ]);
  });

  it("Excludes suggestions with the same key", () => {
    const txs = [...tekrar("2026-06-10", "Kahve", 3), ...tekrar("2026-06-11", "Çay", 2)];
    expect(
      suggestTemplates(txs, HESAPLAR, BUGUN, {
        exclude: [{ name: "  KAHVE ", amount: 9000, method: "cash" }],
      }).map((t) => t.name),
    ).toEqual(["Çay"]);

    // Different categories or payment methods produce different keys.
    expect(
      suggestTemplates(txs, HESAPLAR, BUGUN, {
        exclude: [{ name: "Kahve", amount: 9000 }],
      }).map((t) => t.name),
    ).toEqual(["Kahve", "Çay"]);
  });
});

describe("suggestTemplates: ordering", () => {
  it("Sorts by count, then recency, then name in Turkish alphabetical order", () => {
    const txs = [
      ...tekrar("2026-06-01", "Üç", 3),
      ...tekrar("2026-06-20", "Yeni", 2),
      ...tekrar("2026-06-10", "Eski", 2),
      ...tekrar("2026-06-05", "Zeytin", 2),
      ...tekrar("2026-06-05", "Armut", 2),
    ];
    expect(suggestTemplates(txs, HESAPLAR, BUGUN, { max: 10 }).map((t) => t.name)).toEqual([
      "Üç",
      "Yeni",
      "Eski",
      "Armut",
      "Zeytin",
    ]);
  });

  it("Uses the latest date in the lookback window", () => {
    const txs = [...tekrar("2026-05-01", "Kahve", 3), tx("2026-06-15", "Kahve")];
    expect(suggestTemplates(txs, HESAPLAR, BUGUN)).toMatchObject([
      { name: "Kahve", count: 4, last: "2026-06-15" },
    ]);
  });
});
