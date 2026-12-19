/**
 * Shift all sample dates by the same number of months to preserve their relationships.
 * Clamp days to the end of shorter months and drop future transactions so their planned
 * occurrences remain unpaid.
 */
import { addMonths, monthKey, type IsoDate } from "@/core";

const TX_PATH = /^(islemler|transactions)\/\d{4}\/(\d{4})-(\d{2})\.csv$/;
const DATE = /\b(\d{4})-(\d{2})-(\d{2})\b/g;

/** Anchor month, taken from the latest monthly transaction file. */
export function sampleAnchorMonth(files: Record<string, string>): string | null {
  const months = Object.keys(files)
    .map((p) => TX_PATH.exec(p))
    .flatMap((m) => (m ? [`${m[2]}-${m[3]}`] : []))
    .sort();
  return months.at(-1) ?? null;
}

function monthIndex(key: string): number {
  const [y, m] = key.split("-").map(Number);
  return y! * 12 + (m! - 1);
}

/** Shifts the sample folder to the month of `today` and optionally sets `nick` in scrye.yaml. */
export function shiftSample(
  files: Record<string, string>,
  today: IsoDate,
  options: { nick?: string } = {},
): Record<string, string> {
  const anchor = sampleAnchorMonth(files);
  const months = anchor ? monthIndex(monthKey(today)) - monthIndex(anchor) : 0;
  const shiftDate = (d: string) => (months === 0 ? d : addMonths(d, months));
  const out: Record<string, string> = {};

  for (const [path, text] of Object.entries(files)) {
    let content = text.replace(DATE, (d) => shiftDate(d));
    let target = path;
    const tx = TX_PATH.exec(path);
    if (tx) {
      const moved = shiftDate(`${tx[2]}-${tx[3]}-01`);
      target = `${tx[1]}/${moved.slice(0, 4)}/${moved.slice(0, 7)}.csv`;
      content = dropFutureRows(content, today);
    }
    if (path === "scrye.yaml" && options.nick)
      content = content.replace(/^nick:.*$/m, `nick: ${options.nick}`);
    out[target] = content;
  }
  return out;
}

/** Keeps the CSV header and drops transactions dated after today in the second column. */
function dropFutureRows(csv: string, today: IsoDate): string {
  const lines = csv.split("\n");
  return lines
    .filter((line, i) => {
      if (i === 0) return true;
      const date = /^[^,]*,(\d{4}-\d{2}-\d{2}),/.exec(line)?.[1];
      return !date || date <= today;
    })
    .join("\n");
}
