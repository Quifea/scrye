/**
 * Küçük RFC 4180 CSV okuyucu/yazıcı. Bağımlılık yok, satır numarası verir.
 * Okurken LF ve CRLF kabul edilir, başta BOM varsa atılır; yazarken LF ve son satırda LF.
 */

export interface CsvRow {
  /** Kaydın başladığı satır (1'den). Tırnak içinde satır sonu varsa kayıt birden çok satır sürer. */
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

/** Metni kayıtlara böler. Hücre konumları BOM dahil özgün metne göredir. */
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
  /** Bu hücre tırnakla başladı ve tırnak kapandı; ardından yalnız ayırıcı gelebilir. */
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

/** Hücreyi gerekiyorsa tırnaklar. Formül enjeksiyonuna karşı (=, +, -, @) başa tek tırnak eklenmez: dosya veri, tablo değil. */
export function formatCsvCell(value: string): string {
  return NEEDS_QUOTE.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function formatCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((r) => r.map(formatCsvCell).join(",")).join("\n") + "\n";
}
