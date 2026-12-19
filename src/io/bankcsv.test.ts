import { describe, expect, it } from "vitest";
import { ID_PATTERN, type Transaction } from "../storage";
import {
  assignIds,
  decodeBankText,
  dedupe,
  guessMapping,
  parseBankAmount,
  parseBankDate,
  parseBankRows,
  parseDelimited,
  sniffBankCsv,
  type BankDraft,
} from "./bankcsv";

function importText(text: string, accountId?: string) {
  const sniff = sniffBankCsv(text);
  const mapping = guessMapping(sniff.columns, sniff.rows.slice(sniff.headerIndex + 1));
  return { sniff, mapping, ...parseBankRows(sniff, mapping, { accountId }) };
}

const TR_BORC_ALACAK = [
  "﻿Hesap Sahibi;AHMET YILMAZ",
  "IBAN;TR12 0006 4000 0011 2345 6789 01",
  "Dönem;01.12.2026 - 31.12.2026",
  "",
  "Tarih;Açıklama;Borç;Alacak;Bakiye",
  "01.12.2026;MARKET   ALIŞVERİŞİ;1.234,56;;10.000,00",
  '02.12.2026;"MAAŞ ÖDEMESİ; ARALIK";;25.000,00;35.000,00',
  "03.12.2026 14:22;Fatura;-150,00;;34.850,00",
  ";;;;",
  "Toplam;;1.384,56;25.000,00;",
].join("\r\n");

const TR_SIGNED = [
  "Müşteri No: 12345678",
  "Hesap Hareketleri",
  "İşlem Tarihi;Valör;Açıklama;İşlem Tutarı;Bakiye",
  "05.12.2026;05.12.2026;Kira;-15.000,00 TL;20.000,00 TL",
  "06.12.2026;06.12.2026;İade;(1.234,56);21.234,56 TL",
  "07.12.2026;07.12.2026;Havale gelen;+500 TL;21.734,56 TL",
  "08.12.2026;08.12.2026;Kesinti;12,5 TL;21.722,06 TL",
  "09.12.2026;09.12.2026;Bozuk;abc;0",
].join("\n");

const US_FORMAT = [
  "Date,Description,Amount,Balance",
  '12/31/2026,"Coffee, large",-4.50,100.00',
  '12/01/2026,Salary,"1,234.56","1,334.56"',
  '12/15/2026,"Refund ""store""",$20.00,104.50',
].join("\n");

const TAB_ISO = [
  "Account\t123",
  "",
  "Booking date\tValue date\tDetails\tDebit\tCredit\tBalance",
  "2026-12-01\t2026-12-01\tRent\t1500.00\t\t500.00",
  "2026-12-02\t2026-12-02\tSalary\t\t3000.00\t3500.00",
].join("\n");

describe("parseDelimited", () => {
  it("handles quotes, escapes, CRLF, and newlines inside quoted fields", () => {
    expect(parseDelimited('a;"b;c";"d ""e"""\r\n"x\ny";z\n\n', ";")).toEqual([
      ["a", "b;c", 'd "e"'],
      ["x\ny", "z"],
    ]);
  });
  it("treats quotes inside unquoted cells as literal characters", () => {
    expect(parseDelimited('5" ekran;x', ";")).toEqual([['5" ekran', "x"]]);
  });
});

describe("sniffBankCsv + guessMapping", () => {
  it("skips account metadata and finds debit and credit columns", () => {
    const { sniff, mapping } = importText(TR_BORC_ALACAK);
    expect(sniff.delimiter).toBe(";");
    expect(sniff.headerIndex).toBe(3);
    expect(sniff.columns).toEqual(["Tarih", "Açıklama", "Borç", "Alacak", "Bakiye"]);
    expect(mapping).toEqual({
      date: 0,
      description: 1,
      debit: 2,
      credit: 3,
      dateFormat: "DD.MM.YYYY",
      decimal: ",",
    });
  });

  it("finds signed amounts and ignores value dates and balances", () => {
    const { mapping } = importText(TR_SIGNED);
    expect(mapping).toMatchObject({ date: 0, description: 2, amount: 3, decimal: "," });
    expect(mapping.debit).toBeUndefined();
  });

  it("detects US CSV with comma separators, MM/DD/YYYY, and decimal points", () => {
    const { sniff, mapping } = importText(US_FORMAT);
    expect(sniff.delimiter).toBe(",");
    expect(mapping).toMatchObject({
      date: 0,
      description: 1,
      amount: 2,
      dateFormat: "MM/DD/YYYY",
      decimal: ".",
    });
  });

  it("detects tabs, ISO dates, and debit and credit columns", () => {
    const { sniff, mapping } = importText(TAB_ISO);
    expect(sniff.delimiter).toBe("\t");
    expect(sniff.headerIndex).toBe(1);
    expect(mapping).toMatchObject({
      date: 0,
      description: 2,
      debit: 3,
      credit: 4,
      dateFormat: "YYYY-MM-DD",
      decimal: ".",
    });
  });

  it("uses the widest row as the header when labels are unknown and leaves date at -1", () => {
    const sniff = sniffBankCsv("x;y;z\n1;2;3\n");
    expect(sniff.headerIndex).toBe(0);
    expect(guessMapping(sniff.columns).date).toBe(-1);
  });

  it("treats a combined debit and credit column as signed amounts", () => {
    expect(guessMapping(["Tarih", "Borç/Alacak"]).amount).toBe(1);
  });

  it("defaults ambiguous slash dates to day first", () => {
    expect(guessMapping(["Tarih", "Tutar"], [["01/02/2026", "5"]]).dateFormat).toBe("DD/MM/YYYY");
    expect(guessMapping(["Tarih", "Tutar"], [["25/02/2026", "5"]]).dateFormat).toBe("DD/MM/YYYY");
  });
});

describe("parseBankRows", () => {
  it("parses separate debit and credit columns", () => {
    const { drafts, errors } = importText(TR_BORC_ALACAK, "banka");
    expect(drafts).toEqual([
      {
        row: 5,
        date: "2026-12-01",
        kind: "expense",
        amount: 123456,
        note: "MARKET ALIŞVERİŞİ",
        accountId: "banka",
      },
      {
        row: 6,
        date: "2026-12-02",
        kind: "income",
        amount: 2500000,
        note: "MAAŞ ÖDEMESİ; ARALIK",
        accountId: "banka",
      },
      {
        row: 7,
        date: "2026-12-03",
        kind: "expense",
        amount: 15000,
        note: "Fatura",
        accountId: "banka",
      },
    ]);
    expect(errors).toEqual([{ row: 9, message: 'Tarih tanınmadı: "Toplam" (DD.MM.YYYY)' }]);
  });

  it("parses currency, parentheses, plus signs, and one decimal place, and rejects malformed amounts", () => {
    const { drafts, errors } = importText(TR_SIGNED);
    expect(drafts.map((d) => [d.kind, d.amount, d.note])).toEqual([
      ["expense", 1500000, "Kira"],
      ["expense", 123456, "İade"],
      ["income", 50000, "Havale gelen"],
      ["income", 1250, "Kesinti"],
    ]);
    expect(errors).toEqual([{ row: 8, message: 'Tutar tanınmadı: "abc"' }]);
  });

  it("parses US-formatted rows", () => {
    const { drafts, errors } = importText(US_FORMAT);
    expect(errors).toEqual([]);
    expect(drafts.map((d) => [d.date, d.kind, d.amount, d.note])).toEqual([
      ["2026-12-31", "expense", 450, "Coffee, large"],
      ["2026-12-01", "income", 123456, "Salary"],
      ["2026-12-15", "income", 2000, 'Refund "store"'],
    ]);
  });

  it("parses tab-delimited rows with ISO dates", () => {
    const { drafts } = importText(TAB_ISO);
    expect(drafts.map((d) => [d.date, d.kind, d.amount])).toEqual([
      ["2026-12-01", "expense", 150000],
      ["2026-12-02", "income", 300000],
    ]);
  });

  it("rejects invalid dates, zero or empty amounts, and rows with both amount columns filled", () => {
    const text = [
      "Tarih;Borç;Alacak",
      "31.02.2026;5;",
      "01.12.2026;0,00;",
      "02.12.2026;;",
      "03.12.2026;5;6",
    ].join("\n");
    const { drafts, errors } = importText(text);
    expect(drafts).toEqual([]);
    expect(errors.map((e) => e.row)).toEqual([2, 3, 4, 5]);
    expect(errors[1]!.message).toMatch(/sıfır/);
    expect(errors[2]!.message).toMatch(/boş/);
    expect(errors[3]!.message).toMatch(/Hem borç hem alacak/);
  });

  it("reports one error when columns have not been selected", () => {
    const sniff = sniffBankCsv("a;b\n1;2\n");
    const result = parseBankRows(sniff, { date: -1, dateFormat: "DD.MM.YYYY", decimal: "," }, {});
    expect(result.errors).toHaveLength(1);
    const noAmount = parseBankRows(sniff, { date: 0, dateFormat: "DD.MM.YYYY", decimal: "," });
    expect(noAmount.errors[0]!.message).toMatch(/Tutar/);
  });
});

describe("parseBankAmount", () => {
  it.each([
    ["1.234,56", ",", 123456],
    ["-1.234,56", ",", -123456],
    ["1.234,56 TL", ",", 123456],
    ["₺1.234,56", ",", 123456],
    ["(1.234,56)", ",", -123456],
    ["1.234,56-", ",", -123456],
    ["1 234,56", ",", 123456],
    ["1 234,56", ",", 123456],
    ["1,234.56", ".", 123456],
    ["-1,234.56", ".", -123456],
    ["1,234.56", ",", 123456], // Try the other format if the expected format fails.
    ["12.50", ",", 1250],
    ["1.234", ",", 123400],
    ["1.234", ".", 123400],
    ["1.234.567,8", ",", 123456780],
    ["0,01", ",", 1],
    ["7", ",", 700],
  ] as const)("%s (%s) → %d", (text, decimal, expected) => {
    expect(parseBankAmount(text, decimal)).toBe(expected);
  });

  it("returns null for an empty cell", () => {
    expect(parseBankAmount("", ",")).toBeNull();
    expect(parseBankAmount("  TL ", ",")).toBeNull();
  });

  it.each(["abc", "1,2,3", "12.345,678", "1..2", "1e5", "--5"])("rejects: %s", (t) => {
    expect(() => parseBankAmount(t, ",")).toThrow(/tanınmadı/);
  });
});

describe("parseBankDate", () => {
  it("parses supported date formats", () => {
    expect(parseBankDate("1.2.2026", "DD.MM.YYYY")).toBe("2026-02-01");
    expect(parseBankDate("01/02/2026", "DD/MM/YYYY")).toBe("2026-02-01");
    expect(parseBankDate("01/02/2026", "MM/DD/YYYY")).toBe("2026-01-02");
    expect(parseBankDate("2026-02-01T10:00:00", "YYYY-MM-DD")).toBe("2026-02-01");
    expect(parseBankDate("29.02.2026", "DD.MM.YYYY")).toBeNull();
    expect(parseBankDate("2026-02-01", "DD.MM.YYYY")).toBeNull();
    expect(parseBankDate("13/13/2026", "MM/DD/YYYY")).toBeNull();
  });
});

describe("dedupe", () => {
  const draft = (row: number, note = "Kahve", amount = 5000): BankDraft => ({
    row,
    date: "2026-12-05",
    kind: "expense",
    amount,
    note,
  });
  const tx = (id: string, note?: string): Transaction => ({
    id,
    date: "2026-12-05",
    kind: "expense",
    amount: 5000,
    note,
  });

  it("keeps two new rows when three matching rows are imported and one already exists", () => {
    const drafts = [draft(1), draft(2), draft(3)];
    const { fresh, duplicates } = dedupe(drafts, [tx("t-1", "kahve")]);
    expect(duplicates.map((d) => d.row)).toEqual([1]);
    expect(fresh.map((d) => d.row)).toEqual([2, 3]);
  });

  it("normalizes Turkish letter casing and whitespace in descriptions", () => {
    const { duplicates } = dedupe([draft(1, "  İADE   MAĞAZA ")], [tx("t-1", "iade mağaza")]);
    expect(duplicates).toHaveLength(1);
  });

  it("keeps rows with a different amount, kind, or date", () => {
    const { fresh } = dedupe(
      [
        draft(1, "Kahve", 5001),
        { ...draft(2), kind: "income" },
        { ...draft(3), date: "2026-12-06" },
      ],
      [tx("t-1", "Kahve")],
    );
    expect(fresh).toHaveLength(3);
  });

  it("adds no transactions when importing the same file twice", () => {
    const { drafts } = importText(TR_BORC_ALACAK, "banka");
    const first = assignIds(dedupe(drafts, []).fresh, []);
    const second = dedupe(drafts, first);
    expect(second.fresh).toEqual([]);
    expect(second.duplicates).toHaveLength(drafts.length);
  });

  it("matches drafts and transactions that both lack a description", () => {
    const { duplicates } = dedupe([{ ...draft(1), note: undefined }], [tx("t-1")]);
    expect(duplicates).toHaveLength(1);
  });
});

describe("assignIds", () => {
  it("generates unique b-YYYYMMDD-xxxx IDs that match ID_PATTERN", () => {
    const drafts: BankDraft[] = [
      { row: 1, date: "2026-12-05", kind: "expense", amount: 100, note: "a", accountId: "banka" },
      { row: 2, date: "2026-12-05", kind: "income", amount: 200 },
    ];
    // The deterministic generator starts with "0000" and advances on a collision.
    const values = [0, 0, 0, 0.5];
    let i = 0;
    const random = () => values[i++] ?? 0.9;
    const txs = assignIds(drafts, ["b-20261205-0000"], random);
    expect(txs.map((t) => t.id)).toEqual(["b-20261205-i000", "b-20261205-weee"]);
    for (const t of txs) expect(ID_PATTERN.test(t.id)).toBe(true);
    expect(txs[0]).toEqual({
      id: "b-20261205-i000",
      date: "2026-12-05",
      kind: "expense",
      amount: 100,
      note: "a",
      accountId: "banka",
    });
    expect(txs[1]).not.toHaveProperty("note");
  });

  it("keeps IDs unique across many transactions", () => {
    const drafts = Array.from({ length: 500 }, (_, row) => ({
      row,
      date: "2026-12-05",
      kind: "expense" as const,
      amount: 1,
    }));
    const ids = assignIds(drafts, []).map((t) => t.id);
    expect(new Set(ids).size).toBe(500);
  });
});

describe("decodeBankText", () => {
  // Reverse the decoder's table to encode Windows-1254. TextEncoder only writes UTF-8.
  const CP1254 = new Map<string, number>();
  for (let b = 0; b < 256; b++) {
    const ch = new TextDecoder("windows-1254").decode(new Uint8Array([b]));
    if (!CP1254.has(ch)) CP1254.set(ch, b);
  }
  const encode1254 = (text: string) =>
    Uint8Array.from([...text], (ch) => {
      const b = CP1254.get(ch);
      if (b === undefined) throw new Error(`1254'te yok: ${ch}`);
      return b;
    });
  const utf8 = (text: string) => new TextEncoder().encode(text);
  const withPrefix = (prefix: number[], body: Uint8Array) => Uint8Array.from([...prefix, ...body]);

  const GARANTI = [
    "Hesap Hareketleri",
    "Tarih;Açıklama;Etiket;İşlem Tutarı;Bakiye",
    "01.12.2026;ÇİÇEKÇİ GÜLŞEN;Çiçek;-450,00;9.550,00",
    "02.12.2026;MAAŞ ÖDEMESİ ŞİRKET;;25.000,00;34.550,00",
    "03.12.2026;Öğle yemeği çay şeker;;-120,50;34.429,50",
  ].join("\r\n");

  it("round-trips Turkish characters in UTF-8 and Windows-1254", () => {
    const letters = "ŞĞİÜÖÇşğıüöç";
    expect(decodeBankText(utf8(letters))).toEqual({ text: letters, encoding: "utf-8" });
    expect(decodeBankText(encode1254(letters))).toEqual({
      text: letters,
      encoding: "windows-1254",
    });
  });

  it("strips BOMs and recognizes UTF-16 LE and BE", () => {
    const text = "Tarih;Açıklama";
    expect(decodeBankText(withPrefix([0xef, 0xbb, 0xbf], utf8(text)))).toEqual({
      text,
      encoding: "utf-8",
    });
    const le = new Uint8Array(text.length * 2);
    const be = new Uint8Array(text.length * 2);
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      le[i * 2] = code & 0xff;
      le[i * 2 + 1] = code >> 8;
      be[i * 2] = code >> 8;
      be[i * 2 + 1] = code & 0xff;
    }
    expect(decodeBankText(withPrefix([0xff, 0xfe], le))).toEqual({ text, encoding: "utf-16le" });
    expect(decodeBankText(withPrefix([0xfe, 0xff], be))).toEqual({ text, encoding: "utf-16be" });
  });

  it("decodes ASCII as UTF-8 and returns empty text for an empty file", () => {
    expect(decodeBankText(utf8("Date,Amount"))).toEqual({
      text: "Date,Amount",
      encoding: "utf-8",
    });
    expect(decodeBankText(new Uint8Array())).toEqual({ text: "", encoding: "utf-8" });
  });

  it("decodes equivalent UTF-8 and Windows-1254 statements to identical transactions", () => {
    const fromUtf8 = decodeBankText(withPrefix([0xef, 0xbb, 0xbf], utf8(GARANTI)));
    const from1254 = decodeBankText(encode1254(GARANTI));
    expect(from1254.encoding).toBe("windows-1254");
    expect(from1254.text).toBe(fromUtf8.text);
    expect(from1254.text).toBe(GARANTI);

    const a = importText(fromUtf8.text, "banka");
    const b = importText(from1254.text, "banka");
    expect(b.sniff.columns).toEqual(["Tarih", "Açıklama", "Etiket", "İşlem Tutarı", "Bakiye"]);
    expect(b.mapping.description).toBe(1);
    expect(b.errors).toEqual([]);
    expect(b.drafts.map((d) => d.note)).toEqual([
      "ÇİÇEKÇİ GÜLŞEN",
      "MAAŞ ÖDEMESİ ŞİRKET",
      "Öğle yemeği çay şeker",
    ]);
    expect(b.drafts.map((d) => d.amount)).toEqual([45000, 2500000, 12050]);
    expect(b.drafts).toEqual(a.drafts);
  });

  it("deduplicates a UTF-8 statement after importing its Windows-1254 equivalent", () => {
    const first = importText(decodeBankText(encode1254(GARANTI)).text, "banka").drafts;
    const saved = assignIds(dedupe(first, []).fresh, []);
    expect(saved).toHaveLength(3);
    const second = importText(decodeBankText(utf8(GARANTI)).text, "banka").drafts;
    const result = dedupe(second, saved);
    expect(result.fresh).toEqual([]);
    expect(result.duplicates).toHaveLength(3);
  });
});
