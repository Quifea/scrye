/**
 * Plans a backup restore by adding missing files and merging transaction CSVs by ID.
 * Existing rows win, even when an ID appears in another month. Other conflicts keep the
 * existing file and are reported. Restoring never deletes files.
 */
import {
  decodeTransactions,
  encodeTransactions,
  PATHS,
  type Lang,
  type Transaction,
} from "../storage";

export interface RestorePlan {
  /** Exists only in the backup. */
  added: string[];
  /** Identical in both locations after normalizing line endings. */
  identical: string[];
  /** Exists in both locations with different contents. */
  conflicts: string[];
  /** Exists only in the current folder. */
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
  /** New files copied as-is. */
  added: string[];
  /** Merged transaction files and their counts of added backup rows. */
  merged: { path: string; addedRows: number }[];
  /** Conflicts resolved by keeping the existing file. */
  keptCurrent: string[];
  identical: string[];
  /** Warnings to display, such as unreadable CSV files. */
  issues: string[];
}

export interface MergeResult {
  /** New or modified files to write. */
  files: Record<string, string>;
  report: MergeReport;
}

function isTransactionsCsv(path: string, lang: Lang): boolean {
  return path.startsWith(`${PATHS.transactionsDir[lang]}/`) && path.toLowerCase().endsWith(".csv");
}

/** Returns only the writes needed to merge a backup, preserving existing data on conflicts. */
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

  // Index all existing transaction IDs to avoid adding duplicates across months.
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
      // Copy the invalid file as-is so the user can see and fix the issue in the app.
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
