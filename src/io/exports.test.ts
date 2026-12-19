import { describe, expect, it } from "vitest";
import { ScryeStore, type ScryeData } from "../storage";
import { sampleAdapter } from "../storage/testing";
import { excelTextCell, exportCsvForExcel, exportJson } from "./exports";

function data(partial: Partial<ScryeData> = {}): ScryeData {
  return {
    initialized: true,
    config: {
      version: 1,
      lang: "tr",
      currency: "TRY",
      variableBudget: 1250050,
      budgets: { Market: 400000, "Dışarıda yemek": 5 },
    },
    accounts: [{ id: "banka", name: "Maaş hesabı", type: "bank", openingBalance: 425000 }],
    items: [
      {
        id: "kira",
        name: "Kira",
        kind: "expense",
        amount: 1500000,
        rule: {
          freq: "monthly",
          start: "2026-01-05",
          exceptions: [
            { date: "2026-02-05", amount: 1600001 },
            { date: "2026-03-05", skip: true },
          ],
        },
        note: "",
        group: "bill",
      },
    ],
    transactions: [
      { id: "t-2", date: "2026-12-06", kind: "expense", amount: 84235, accountId: "banka" },
      {
        id: "t-1",
        date: "2026-12-05",
        kind: "income",
        amount: 1250050,
        note: 'Maaş; "aralık"',
        category: "=HYPERLINK(1)",
      },
      {
        id: "t-3",
        date: "2026-12-12",
        kind: "expense",
        amount: 5,
        installments: 12,
        itemId: "kira",
      },
    ],
    issues: [],
    brokenFiles: [],
    skippedFiles: [],
    readOnly: false,
    needsMigration: false,
    ...partial,
  };
}

describe("exportJson", () => {
  it("writes amounts as decimal strings", () => {
    const text = exportJson(data());
    const doc = JSON.parse(text);
    expect(doc.format).toBe("scrye-export");
    expect(doc.schema).toBe(1);
    expect(doc.config.variableBudget).toBe("12500.50");
    expect(doc.config.budgets).toEqual({ Market: "4000.00", "Dışarıda yemek": "0.05" });
    expect(doc.accounts[0].openingBalance).toBe("4250.00");
    expect(doc.items[0].amount).toBe("15000.00");
    expect(doc.items[0].group).toBe("bill");
    expect(doc.items[0].rule.exceptions[0].amount).toBe("16000.01");
    expect(doc.items[0].rule.exceptions[1]).toEqual({ date: "2026-03-05", skip: true });
    expect(doc.transactions.map((t: { amount: string }) => t.amount)).toEqual([
      "12500.50",
      "842.35",
      "0.05",
    ]);
    // Every amount is quoted in the output.
    expect(text).not.toMatch(/"amount": \d/);
    expect(text).toContain('\n  "config": {');
    expect(text.endsWith("}\n")).toBe(true);
  });

  it("sorts transactions by date and omits issues", () => {
    const doc = JSON.parse(exportJson(data()));
    expect(doc.transactions.map((t: { id: string }) => t.id)).toEqual(["t-1", "t-2", "t-3"]);
    expect(doc.issues).toBeUndefined();
  });

  it("exports the sample folder", async () => {
    const store = new ScryeStore(sampleAdapter());
    const loaded = await store.load();
    const doc = JSON.parse(exportJson(loaded));
    expect(doc.transactions.length).toBe(loaded.transactions.length);
    for (const t of doc.transactions) expect(t.amount).toMatch(/^\d+\.\d{2}$/);
  });
});

describe("exportCsvForExcel", () => {
  const csv = exportCsvForExcel(data());
  const lines = csv.slice(1).split("\r\n");

  it("emits a BOM, semicolon separators, and CRLF", () => {
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(csv.replace(/\r\n/g, "")).not.toContain("\n");
    expect(lines[0]).toBe("Tarih;Tür;Tutar;Hesap;Kategori;Kalem;Açıklama;Taksit");
  });

  it("formats Turkish dates and decimals, labels, escaping, and formula protection", () => {
    expect(lines[1]).toBe(`05.12.2026;Gelir;12500,50;;'=HYPERLINK(1);;"Maaş; ""aralık""";`);
    expect(lines[2]).toBe("06.12.2026;Gider;842,35;Maaş hesabı;;;;");
    expect(lines[3]).toBe("12.12.2026;Gider;0,05;;;Kira;;12");
    expect(lines[4]).toBe("");
    expect(lines).toHaveLength(5);
  });

  it("excelTextCell", () => {
    expect(excelTextCell("+90 555")).toBe("'+90 555");
    expect(excelTextCell("-5")).toBe("'-5");
    expect(excelTextCell("@SUM")).toBe("'@SUM");
    expect(excelTextCell("\tx")).toBe("'\tx");
    expect(excelTextCell("a\nb")).toBe('"a\nb"');
    expect(excelTextCell(" boşluk")).toBe('" boşluk"');
    expect(excelTextCell("Market, indirim")).toBe("Market, indirim");
    expect(excelTextCell("")).toBe("");
  });

  it("exports only the header when there are no transactions", () => {
    expect(exportCsvForExcel(data({ transactions: [] }))).toBe(
      "﻿Tarih;Tür;Tutar;Hesap;Kategori;Kalem;Açıklama;Taksit\r\n",
    );
  });
});
