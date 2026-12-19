/**
 * RFC 4180 CSV reader and writer with no dependencies and line tracking.
 * The reader accepts LF and CRLF and strips a leading BOM. The writer ends each record with LF.
 */

export interface CsvRow {
  /** One-based starting line of the record. Quoted line breaks can span multiple lines. */
  line: number;
  cells: string[];
}

export class CsvError extends Error {
  constructor(
    message: string,
    readonly line: number,
  ) {
    super(message);
    this.name = "CsvError";
  }
}

/** Parses records and reports cell offsets in the original text, including the BOM. */
export function parseCsv(
  src: string,
  onCell?: (value: string, row: number, column: number, start: number, end: number) => void,
): CsvRow[] {
  const rows: CsvRow[] = [];
  let cells: string[] = [];
  let cell = "";
  let line = 1;
  let rowLine = 1;
  let i = src.startsWith("\uFEFF") ? 1 : 0;
  let start = i;
  let quoted = false;
  /** Once a quoted cell closes, only a delimiter can follow on the same line. */
  let closed = false;

  const endCell = () => {
    onCell?.(cell, rows.length, cells.length, start, i);
    cells.push(cell);
    cell = "";
    closed = false;
  };
  const endRow = () => {
    endCell();
    const blank = cells.length === 1 && cells[0] === "";
    if (!blank) rows.push({ line: rowLine, cells });
    cells = [];
  };

  while (i < src.length) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
        closed = true;
        i += 1;
        continue;
      }
      if (ch === "\n") line += 1;
      if (ch === "\r" && src[i + 1] === "\n") {
        i += 1;
        continue;
      }
      cell += ch;
      i += 1;
      continue;
    }
    if (ch === ",") {
      endCell();
      i += 1;
      start = i;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      endRow();
      i += ch === "\r" && src[i + 1] === "\n" ? 2 : 1;
      start = i;
      line += 1;
      rowLine = line;
      continue;
    }
    if (closed) throw new CsvError("Kapanan tırnaktan sonra virgül bekleniyordu", line);
    if (ch === '"') {
      if (cell !== "") throw new CsvError("Tırnak hücrenin ortasında açılamaz", line);
      quoted = true;
      i += 1;
      continue;
    }
    cell += ch;
    i += 1;
  }
  if (quoted) throw new CsvError("Kapanmamış tırnak", rowLine);
  if (cell !== "" || cells.length > 0 || closed) endRow();
  return rows;
}

const NEEDS_QUOTE = /[",\r\n]|^\s|\s$/;

/** Quotes cells as needed and preserves raw values for storage. */
export function formatCsvCell(value: string): string {
  return NEEDS_QUOTE.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function formatCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((r) => r.map(formatCsvCell).join(",")).join("\n") + "\n";
}
