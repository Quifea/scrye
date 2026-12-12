/**
 * Yedekten geri yükleme planı ve "birleştir" politikası.
 *
 *  - Yedekte olup klasörde olmayan dosya eklenir.
 *  - İki tarafta da olan işlem CSV'si satır satır birleşir: aynı id'de mevcut kazanır,
 *    yalnız yedekte olan satırlar eklenir (id başka bir ay dosyasında varsa da eklenmez).
 *  - Diğer çakışan dosyalarda (ayar, hesaplar, kurallar) mevcut dosya korunur ve listelenir.
 *  - Hiçbir dosya silinmez.
 */
import {
  decodeTransactions,
  encodeTransactions,
  PATHS,
  type Lang,
  type Transaction,
} from "../storage";

export interface RestorePlan {
  /** Yalnız yedekte var. */
  added: string[];
  /** İki tarafta da aynı (satır sonu farkı gözetilmez). */
  identical: string[];
  /** İki tarafta da var, içerik farklı. */
  conflicts: string[];
  /** Yalnız mevcut klasörde var. */
  onlyCurrent: string[];
}

const sameText = (a: string, b: string) => a.replace(/\r\n/g, "\n") === b.replace(/\r\n/g, "\n");

export function planRestore(
  current: Record<string, string>,
  backup: Record<string, string>,
): RestorePlan {
  const plan: RestorePlan = { added: [], identical: [], conflicts: [], onlyCurrent: [] };
  for (const path of Object.keys(backup).sort()) {
    const mine = current[path];
    if (mine === undefined) plan.added.push(path);
    else if (sameText(mine, backup[path]!)) plan.identical.push(path);
    else plan.conflicts.push(path);
  }
  for (const path of Object.keys(current).sort()) {
    if (!(path in backup)) plan.onlyCurrent.push(path);
  }
  return plan;
}

export interface MergeReport {
  /** Olduğu gibi eklenen yeni dosyalar. */
  added: string[];
  /** Birleştirilen işlem dosyaları ve yedekten eklenen satır sayısı. */
  merged: { path: string; addedRows: number }[];
  /** Çakışan, mevcut hâli korunan dosyalar. */
  keptCurrent: string[];
  identical: string[];
  /** Kullanıcıya gösterilecek uyarılar (ör. okunamayan CSV). */
  issues: string[];
}

export interface MergeResult {
  /** Yazılması gereken dosyalar: yalnız eklenen ve değişen yollar. */
  files: Record<string, string>;
  report: MergeReport;
}

function isTransactionsCsv(path: string, lang: Lang): boolean {
  return path.startsWith(`${PATHS.transactionsDir[lang]}/`) && path.toLowerCase().endsWith(".csv");
}

/**
 * "Birleştir" politikasını uygular. Dönen `files` yalnız yazılacak dosyaları içerir; mevcut
 * klasördeki hiçbir dosya silinmez ya da yedeğin hâliyle ezilmez.
 */
export function mergeFiles(
  current: Record<string, string>,
  backup: Record<string, string>,
  lang: Lang,
): MergeResult {
  const plan = planRestore(current, backup);
  const files: Record<string, string> = {};
  const report: MergeReport = {
    added: [],
    merged: [],
    keptCurrent: [],
    identical: plan.identical,
    issues: [],
  };

  // Mevcut klasördeki bütün işlem id'leri: yedekten gelen satır başka ayda varsa eklenmez.
  const currentIds = new Set<string>();
  const decodedCurrent = new Map<string, ReturnType<typeof decodeTransactions>>();
  for (const [path, text] of Object.entries(current)) {
    if (!isTransactionsCsv(path, lang)) continue;
    const decoded = decodeTransactions(text, path, lang);
    decodedCurrent.set(path, decoded);
    for (const tx of decoded.transactions) currentIds.add(tx.id);
  }

  for (const path of plan.added) {
    const text = backup[path]!;
    if (!isTransactionsCsv(path, lang)) {
      files[path] = text;
      report.added.push(path);
      continue;
    }
    const decoded = decodeTransactions(text, path, lang);
    const clashing = decoded.transactions.filter((t) => currentIds.has(t.id));
    if (decoded.issues.hasErrors || clashing.length === 0) {
      // Hatalı dosya da olduğu gibi eklenir: kullanıcı uygulamada sorunu görüp düzeltebilir.
      files[path] = text;
      report.added.push(path);
      if (decoded.issues.hasErrors) report.issues.push(`${path}: yedekteki dosyada hata var`);
      continue;
    }
    const kept = decoded.transactions.filter((t) => !currentIds.has(t.id));
    report.issues.push(
      `${path}: ${clashing.length} satırın id'si klasörde başka dosyada var, eklenmedi`,
    );
    if (kept.length > 0) {
      files[path] = encodeTransactions(kept, lang, decoded.header);
      report.added.push(path);
    }
    for (const t of kept) currentIds.add(t.id);
  }

  for (const path of plan.conflicts) {
    if (!isTransactionsCsv(path, lang)) {
      report.keptCurrent.push(path);
      continue;
    }
    const mine = decodedCurrent.get(path)!;
    const theirs = decodeTransactions(backup[path]!, path, lang);
    if (mine.issues.hasErrors || theirs.issues.hasErrors) {
      report.keptCurrent.push(path);
      report.issues.push(
        `${path}: ${mine.issues.hasErrors ? "mevcut" : "yedekteki"} dosyada hata var, birleştirilmedi`,
      );
      continue;
    }
    const additions: Transaction[] = theirs.transactions.filter((t) => !currentIds.has(t.id));
    if (additions.length === 0) {
      report.keptCurrent.push(path);
      continue;
    }
    for (const t of additions) currentIds.add(t.id);
    files[path] = encodeTransactions([...mine.transactions, ...additions], lang, mine.header);
    report.merged.push({ path, addedRows: additions.length });
  }
  return { files, report };
}
