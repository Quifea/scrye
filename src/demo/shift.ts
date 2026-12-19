/**
 * Demo verisini bugüne taşır. Örnek klasör belli bir aya göre yazılmış (en son işlem dosyasının
 * ayı); demo açıldığında tüm tarihler aradaki ay farkı kadar kaydırılır. Gün korunur (ayda o gün
 * yoksa ay sonuna kayar), böylece kurallar, istisnalar, taksit başlangıcı ve işlemler arasındaki
 * ilişki bozulmaz. Bugünden sonraya düşen gerçekleşmiş işlemler atılır: henüz olmamış bir şey
 * "ödendi" görünmesin, kuralın planlanan kaydı olarak kalsın.
 */
import { addMonths, monthKey, type IsoDate } from "@/core";

const TX_PATH = /^(islemler|transactions)\/\d{4}\/(\d{4})-(\d{2})\.csv$/;
const DATE = /\b(\d{4})-(\d{2})-(\d{2})\b/g;

/** Örnek verinin yazıldığı ay ("2026-12"): en son aylık işlem dosyası. */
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

/** Örnek klasörü `today`in ayına kaydırır; `nick` verilirse scrye.yaml'daki hitap değişir. */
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

/** İşlem CSV'sinde tarihi (2. sütun) bugünden sonra olan satırları atar; başlık kalır. */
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
