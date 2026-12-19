import { describe, expect, it } from "vitest";
import { CsvError, formatCsv, parseCsv } from "./csv";

describe("parseCsv", () => {
  it("parses simple rows and tracks line numbers", () => {
    expect(parseCsv("a,b\n1,2\n")).toEqual([
      { line: 1, cells: ["a", "b"] },
      { line: 2, cells: ["1", "2"] },
    ]);
  });

  it("accepts CRLF and BOM and skips blank lines", () => {
    expect(parseCsv("\uFEFFa,b\r\n\r\n1,2\r\n")).toEqual([
      { line: 1, cells: ["a", "b"] },
      { line: 3, cells: ["1", "2"] },
    ]);
  });

  it("parses quoted cells with escaped quotes, commas, and line breaks", () => {
    const rows = parseCsv('id,not\n1,"a, ""b""\nc"\n2,x');
    expect(rows[1]).toEqual({ line: 2, cells: ["1", 'a, "b"\nc'] });
    expect(rows[2]).toEqual({ line: 4, cells: ["2", "x"] });
  });

  it("accepts an empty final cell without a final line break", () => {
    expect(parseCsv("a,b\n1,")).toEqual([
      { line: 1, cells: ["a", "b"] },
      { line: 2, cells: ["1", ""] },
    ]);
    // A row with one empty cell counts as a blank line.
    expect(parseCsv('a\n""')).toEqual([{ line: 1, cells: ["a"] }]);
  });

  it("reports malformed quotes with line numbers", () => {
    expect(() => parseCsv('a\n"açık')).toThrow(CsvError);
    expect(() => parseCsv('a\nx"y"')).toThrow(/ortasında/);
    try {
      parseCsv('a\nb\n"x"y');
    } catch (err) {
      expect((err as CsvError).line).toBe(3);
    }
  });
});

describe("formatCsv", () => {
  it("quotes as needed, ends with LF, and round-trips", () => {
    const rows = [
      ["id", "not"],
      ["1", 'virgül, "tırnak"'],
      ["2", "çok\nsatır"],
      ["3", " boşluk"],
      ["4", "düz"],
    ];
    const text = formatCsv(rows);
    expect(text.endsWith("\n")).toBe(true);
    expect(text).not.toContain("\r");
    expect(text).toContain("4,düz\n");
    expect(parseCsv(text).map((r) => r.cells)).toEqual(rows);
  });
});
