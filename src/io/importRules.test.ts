import { describe, expect, it } from "vitest";
import type { Transaction } from "../storage";
import type { BankDraft } from "./bankcsv";
import {
  applyImportRules,
  cleanRules,
  learnFromHistory,
  matchRule,
  merchantKey,
  normalizeForMatch,
  type ImportRule,
} from "./importRules";

function tx(partial: Partial<Transaction> & Pick<Transaction, "id" | "date">): Transaction {
  return {
    kind: "expense",
    amount: 1000,
    ...partial,
  };
}

function draft(partial: Partial<BankDraft> = {}): BankDraft {
  return {
    row: 2,
    date: "2026-12-01",
    kind: "expense",
    amount: 12345,
    ...partial,
  };
}

describe("normalizeForMatch", () => {
  it("normalizes Turkish casing and characters", () => {
    expect(normalizeForMatch("ŞOK")).toBe("sok");
    expect(normalizeForMatch("İSTANBUL")).toBe("istanbul");
    expect(normalizeForMatch("ıspanak")).toBe("ispanak");
    expect(normalizeForMatch("ISPANAK")).toBe("ispanak");
    expect(normalizeForMatch("IĞDIR ÇAĞRI ÖĞÜN")).toBe("igdir cagri ogun");
  });

  it("normalizes punctuation and repeated whitespace", () => {
    expect(normalizeForMatch("Netflix.com")).toBe("netflix com");
    expect(normalizeForMatch("POS SATIS - SHELL KADIKOY")).toBe("pos satis shell kadikoy");
    expect(normalizeForMatch("  A101\tMarket  ")).toBe("a101 market");
    expect(normalizeForMatch("MIGROS TICARET A.S. ISTANBUL")).toBe("migros ticaret a s istanbul");
  });
});

describe("matchRule", () => {
  it("matches across punctuation and Turkish character differences", () => {
    const rules: ImportRule[] = [
      { match: "netflix", category: "Abonelik" },
      { match: "a101", category: "Market" },
      { match: "şok", category: "Market" },
    ];
    expect(matchRule("Netflix.com", "expense", rules)).toBe(0);
    expect(matchRule("A101", "expense", rules)).toBe(1);
    expect(matchRule("SOK MARKET", "expense", rules)).toBe(2);
  });

  it("matches only at the beginning of a word", () => {
    const rules: ImportRule[] = [{ match: "gaz", category: "Fatura" }];
    expect(matchRule("MAGAZA", "expense", rules)).toBe(-1);
    expect(matchRule("IGDAS GAZ", "expense", rules)).toBe(0);
    expect(matchRule("MAGAZA GAZ", "expense", rules)).toBe(0);
  });

  it("prefers the longest normalized match", () => {
    const rules: ImportRule[] = [
      { match: "shell", category: "Yakıt" },
      { match: "shell market", category: "Market" },
    ];
    expect(matchRule("POS SATIS - SHELL MARKET KADIKOY", "expense", rules)).toBe(1);
  });

  it("prefers the earlier rule when match lengths tie", () => {
    const rules: ImportRule[] = [
      { match: "shell", category: "Yakıt" },
      { match: "metro", category: "Market" },
    ];
    expect(matchRule("SHELL METRO", "expense", rules)).toBe(0);
  });

  it("applies the rule's kind filter", () => {
    const rules: ImportRule[] = [
      { match: "maas", category: "Gelir", kind: "income" },
      { match: "maas", category: "Gider", kind: "expense" },
    ];
    expect(matchRule("MAAŞ ÖDEMESİ", "income", rules)).toBe(0);
    expect(matchRule("MAAŞ ÖDEMESİ", "expense", rules)).toBe(1);
    expect(
      matchRule("MAAŞ ÖDEMESİ", "expense", [{ match: "maas", category: "Gelir", kind: "income" }]),
    ).toBe(-1);
  });

  it("ignores empty and punctuation-only match strings", () => {
    const rules: ImportRule[] = [
      { match: "   ", category: "Boş" },
      { match: "!!!", category: "Noktalama" },
      { match: "migros", category: "Market" },
    ];
    expect(matchRule("MIGROS", "expense", rules)).toBe(2);
    expect(matchRule("MIGROS", "expense", rules.slice(0, 2))).toBe(-1);
  });
});

describe("merchantKey", () => {
  it("skips stop words, numbers, and single characters, then takes the first two words", () => {
    expect(merchantKey("POS SATIS 1234 MIGROS KADIKOY")).toBe("migros kadikoy");
    expect(merchantKey("A 7 REF TR ŞOK MARKET İSTANBUL")).toBe("sok market");
    expect(merchantKey("Netflix.com")).toBe("netflix com");
  });

  it("returns an empty key when no eligible words remain", () => {
    expect(merchantKey("POS SATIS 1234")).toBe("");
    expect(merchantKey("!!!")).toBe("");
    expect(merchantKey("")).toBe("");
  });
});

describe("learnFromHistory", () => {
  it("learns the most frequent category", () => {
    const history = learnFromHistory([
      tx({ id: "1", date: "2026-01-05", note: "MIGROS KADIKOY", category: "Market" }),
      tx({ id: "2", date: "2026-02-05", note: "POS SATIS MIGROS KADIKOY", category: "Market" }),
      tx({ id: "3", date: "2026-03-05", note: "MIGROS KADIKOY", category: "Gıda" }),
      tx({ id: "4", date: "2026-03-06", note: "MIGROS KADIKOY", category: undefined }),
      tx({ id: "5", date: "2026-03-07", note: undefined, category: "Market" }),
    ]);
    expect(history.get("migros kadikoy")).toBe("Market");
    expect(history.size).toBe(1);
  });

  it("breaks ties by the most recent transaction date", () => {
    const history = learnFromHistory([
      tx({ id: "1", date: "2026-01-10", note: "MIGROS KADIKOY", category: "Market" }),
      tx({ id: "2", date: "2026-02-10", note: "MIGROS KADIKOY", category: "Gıda" }),
    ]);
    expect(history.get("migros kadikoy")).toBe("Gıda");
  });

  it("breaks equal date ties by category name", () => {
    const history = learnFromHistory([
      tx({ id: "1", date: "2026-01-10", note: "MIGROS KADIKOY", category: "Market" }),
      tx({ id: "2", date: "2026-01-10", note: "MIGROS KADIKOY", category: "Gıda" }),
    ]);
    expect(history.get("migros kadikoy")).toBe("Gıda");
  });
});

describe("applyImportRules", () => {
  it("applies the first matching rule even when a later match is longer", () => {
    const rules = [
      { match: "metro", category: "Ulaşım" },
      { match: "shell", category: "Yakıt" },
      { match: "shell market", category: "Market" },
    ];
    const rows = [draft({ note: "SHELL MARKET" })];
    expect(applyImportRules(rows, rules)[0]).toMatchObject({
      category: "Yakıt",
      categorySource: 1,
    });
    expect(applyImportRules(rows, rules.reverse())[0]).toMatchObject({
      category: "Market",
      categorySource: 0,
    });
  });

  it("matches Turkish dotted and dotless I in both cases", () => {
    const rules = [{ match: "İzmir ışık", category: "Ev" }];
    const rows = [draft({ note: "POS İZMİR IŞIK" }), draft({ note: "izmir ışık" })];
    expect(applyImportRules(rows, rules).map((row) => row.categorySource)).toEqual([0, 0]);
  });

  it("uses merchant history only for the row without a matching rule", () => {
    const history = learnFromHistory([
      tx({ id: "1", date: "2026-01-10", note: "SHELL MERKEZ", category: "Yakıt" }),
    ]);
    const rows = [draft({ note: "SHELL MERKEZ MARKET" }), draft({ note: "SHELL MERKEZ" })];
    expect(applyImportRules(rows, [{ match: "market", category: "Gıda" }], history)).toMatchObject([
      { category: "Gıda", categorySource: 0 },
      { category: "Yakıt", categorySource: "history" },
    ]);
  });

  it("prefers rules over history", () => {
    const rules: ImportRule[] = [{ match: "migros", category: "Market" }];
    const history = new Map([["migros kadikoy", "Geçmiş Kategori"]]);
    const result = applyImportRules([draft({ note: "MIGROS KADIKOY" })], rules, history);
    expect(result[0]).toMatchObject({
      category: "Market",
      categorySource: 0,
      note: "MIGROS KADIKOY",
    });
  });

  it("fills the category from history when no rule matches", () => {
    const history = new Map([["migros kadikoy", "Market"]]);
    const result = applyImportRules(
      [draft({ note: "POS SATIS 1234 MIGROS KADIKOY" })],
      [],
      history,
    );
    expect(result[0]).toMatchObject({
      category: "Market",
      categorySource: "history",
    });
  });

  it("leaves drafts without notes uncategorized", () => {
    const rules: ImportRule[] = [{ match: "migros", category: "Market" }];
    const history = new Map([["migros kadikoy", "Market"]]);
    const result = applyImportRules([draft({ accountId: "a1" })], rules, history);
    expect(result[0]?.category).toBeUndefined();
    expect(result[0]?.categorySource).toBeUndefined();
    expect(result[0]).toMatchObject({
      row: 2,
      date: "2026-12-01",
      kind: "expense",
      amount: 12345,
      accountId: "a1",
    });
  });

  it("returns new objects without modifying the input", () => {
    const input: BankDraft = draft({ note: "MIGROS KADIKOY" });
    const original = { ...input };
    Object.freeze(input);
    const rules: ImportRule[] = [{ match: "migros", category: "Market" }];
    const result = applyImportRules([input], rules);
    expect(result[0]).not.toBe(input);
    expect(input).toEqual(original);
    expect("category" in input).toBe(false);
    expect(result[0]).toEqual({ ...original, category: "Market", categorySource: 0 });
  });
});

describe("cleanRules", () => {
  it("trims rules and drops blank fields and later duplicates", () => {
    const input: ImportRule[] = [
      { match: "  migros  ", category: "  Market " },
      { match: "MİGROS", category: "Başka" },
      { match: "migros", category: "Gıda", kind: "expense" },
      { match: "migros", category: "Gıda", kind: "expense" },
      { match: "   ", category: "Market" },
      { match: "shell", category: "" },
      { match: "shell!", category: "Yakıt" },
    ];
    const { rules, dropped } = cleanRules(input);
    expect(rules).toEqual([
      { match: "migros", category: "Market" },
      { match: "migros", category: "Gıda", kind: "expense" },
      { match: "shell!", category: "Yakıt" },
    ]);
    expect(dropped).toBe(4);
  });
});

describe("category assignment with assignIds", () => {
  it("copies the suggested category to the transaction", async () => {
    const { assignIds } = await import("./bankcsv");
    const [tx] = assignIds(
      [
        {
          row: 2,
          date: "2026-12-01",
          kind: "expense",
          amount: 100,
          note: "MIGROS",
          category: "Market",
        },
      ],
      [],
      () => 0.5,
    );
    expect(tx!.category).toBe("Market");
  });
});
