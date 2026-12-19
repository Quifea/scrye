import { describe, expect, it } from "vitest";
import {
  decodeTransactions,
  encodeTransactions,
  monthFromPath,
  transactionsPath,
} from "./transactions";

const FILE = "islemler/2026/2026-12.csv";
const HEAD = "id,tarih,tur,tutar,hesap,kategori,kalem,planlanan,aciklama\n";

describe("paths", () => {
  it("maps months to file paths", () => {
    expect(monthFromPath(FILE)).toBe("2026-12");
    expect(monthFromPath("islemler/2025/2026-12.csv")).toBeNull();
    expect(monthFromPath("islemler/2026/2026-13.csv")).toBeNull();
    expect(transactionsPath("2026-12", "en")).toBe("transactions/2026/2026-12.csv");
  });
});

describe("decodeTransactions", () => {
  it("reads transactions and treats empty cells as absent fields", () => {
    const { transactions, issues } = decodeTransactions(
      `${HEAD}t1,2026-12-01,gelir,30000.00,banka,Maaş,maas,2026-12-01,\nt2,2026-12-06,Gider,842.35,,,,,"market, ""indirim"""\n`,
      FILE,
      "tr",
    );
    expect(issues.items).toEqual([]);
    expect(transactions).toEqual([
      {
        id: "t1",
        date: "2026-12-01",
        kind: "income",
        amount: 3_000_000,
        accountId: "banka",
        category: "Maaş",
        itemId: "maas",
        planned: "2026-12-01",
      },
      { id: "t2", date: "2026-12-06", kind: "expense", amount: 84_235, note: 'market, "indirim"' },
    ]);
  });

  it("reads quoted Turkish amounts and writes canonical amounts", () => {
    const { transactions, issues } = decodeTransactions(
      `${HEAD}t1,2026-12-01,gider,"15.000,00",,,,,\nt2,2026-12-02,gider,"42,5",,,,,\nt3,2026-12-03,gider,1.500,,,,,\n`,
      FILE,
      "tr",
    );
    expect(issues.items).toEqual([]);
    expect(transactions.map((t) => t.amount)).toEqual([1_500_000, 4250, 150_000]);
    expect(encodeTransactions(transactions, "tr")).toContain(",gider,15000.00,");
  });

  it("reports invalid rows by line number and keeps valid rows", () => {
    const { transactions, issues } = decodeTransactions(
      HEAD +
        "t1,2026-12-01,gider,10.00,,,,,\n" +
        "t1,2026-12-02,gider,10.00,,,,,\n" +
        "t3,2026-11-30,gider,10.00,,,,,\n" +
        "t4,2026-12-02,harcama,1.5.0,,,,,\n" +
        "t5,2026-12-02,gider,10.00,,,kira,,\n" +
        "t6,2026-12-02,gider\n" +
        "T 7,2026-12-32,gider,0,,,,2026-12-40,\n",
      FILE,
      "tr",
    );
    expect(transactions.map((t) => t.id)).toEqual(["t1"]);
    const lines = [...new Set(issues.items.map((i) => i.line))];
    expect(lines).toEqual([3, 4, 5, 6, 7, 8]);
    expect(issues.items.find((i) => i.line === 4)!.message).toMatch(/2026-12 dosyasında/);
  });

  it("handles header errors, unknown columns, English headers, malformed CSV, and empty files", () => {
    expect(decodeTransactions("id,tarih\n", FILE, "tr").issues.items.map((i) => i.message)).toEqual(
      ['"tur" sütunu eksik', '"tutar" sütunu eksik'],
    );
    expect(decodeTransactions("id,id,tarih,tur,tutar,\n", FILE, "tr").issues.items).toHaveLength(2);
    const extra = decodeTransactions(
      `id,date,kind,amount,fis_no\nt1,2026-12-01,expense,5,A-12\n`,
      "transactions/2026/2026-12.csv",
      "en",
    );
    expect(extra.transactions[0]!.extra).toEqual({ fis_no: "A-12" });
    expect(extra.issues.items[0]!.severity).toBe("warning");
    expect(decodeTransactions(`${HEAD}"açık`, FILE, "tr").issues.items[0]!.line).toBe(2);
    expect(decodeTransactions("", FILE, "tr").transactions).toEqual([]);
    expect(decodeTransactions(HEAD, "islemler/x.csv", "tr").issues.hasErrors).toBe(true);
  });
});

describe("encodeTransactions", () => {
  it("sorts and round-trips LF output while preserving header names and unknown columns", () => {
    const prev = "ID,Date,Kind,Amount,fis_no\n";
    const txs = [
      {
        id: "b",
        date: "2026-12-02",
        kind: "expense" as const,
        amount: 100,
        extra: { fis_no: "9" },
      },
      { id: "a", date: "2026-12-02", kind: "income" as const, amount: 5, note: "x, y" },
      { id: "c", date: "2026-12-01", kind: "expense" as const, amount: 1 },
    ];
    const text = encodeTransactions(txs, "tr", ["ID", "Date", "Kind", "Amount", "fis_no"]);
    expect(text.split("\n")[0]).toBe(
      "ID,Date,Kind,Amount,hesap,kategori,kalem,planlanan,aciklama,fis_no",
    );
    expect(
      text
        .split("\n")
        .slice(1, 4)
        .map((l) => l.split(",")[0]),
    ).toEqual(["c", "a", "b"]);
    expect(text).not.toContain("\r");
    const back = decodeTransactions(text, FILE, "tr");
    expect(back.issues.items.filter((i) => i.severity === "error")).toEqual([]);
    expect(back.transactions).toHaveLength(3);
    expect(back.transactions.find((t) => t.id === "a")!.note).toBe("x, y");
    expect(prev).toBeTruthy();
    expect(encodeTransactions([], "en")).toBe(
      "id,date,kind,amount,account,category,item,planned,note\n",
    );
  });
});

describe("installment column", () => {
  it("reads optional counts, writes when needed, and reports invalid counts by line", () => {
    const text =
      "id,tarih,tur,tutar,hesap,taksit\n" +
      "t1,2026-12-03,gider,12000.00,kart,12\n" +
      "t2,2026-12-04,gider,50.00,kart,\n" +
      "t3,2026-12-05,gider,10.00,kart,1\n" +
      "t4,2026-12-06,gider,10.00,kart,on\n" +
      "t5,2026-12-07,gider,10.00,kart,49\n";
    const d = decodeTransactions(text, FILE, "tr");
    expect(d.transactions.map((t) => [t.id, t.installments])).toEqual([
      ["t1", 12],
      ["t2", undefined],
      ["t3", undefined],
    ]);
    expect(d.issues.items.filter((i) => i.severity === "error").map((i) => i.line)).toEqual([5, 6]);

    const plain = [{ id: "a", date: "2026-12-01", kind: "expense" as const, amount: 1 }];
    expect(encodeTransactions(plain, "tr").split("\n")[0]).not.toContain("taksit");
    expect(encodeTransactions(plain, "tr", d.header).split("\n")[0]).toContain("taksit");
    const withPlan = encodeTransactions([{ ...plain[0]!, installments: 6 }], "en");
    expect(withPlan.split("\n")[0]!.endsWith(",installments")).toBe(true);
    expect(withPlan.split("\n")[1]!.endsWith(",6")).toBe(true);
    expect(decodeTransactions(withPlan, FILE, "en").transactions[0]!.installments).toBe(6);
  });
});
