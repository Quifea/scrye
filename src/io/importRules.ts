/**
 * Suggests bank import categories from user rules and transaction history.
 *
 * Rules match at word starts after normalizing Turkish casing, punctuation, and whitespace.
 * History suggests the most frequent category for the derived merchant key.
 */
import type { ItemKind } from "../core";
import type { Transaction } from "../storage";
import type { BankDraft } from "./bankcsv";

/** Assigns `category` when the description matches `match`. */
export interface ImportRule {
  /** User-entered match text, such as "migros". */
  match: string;
  /** Category to assign, such as "Groceries". */
  category: string;
  /** When set, limits the rule to drafts of this kind. */
  kind?: ItemKind;
}

export interface CategorizedDraft extends BankDraft {
  category?: string;
  /** Index of the matching rule, or "history" for a category learned from past transactions. */
  categorySource?: number | "history";
}

/**
 * Lowercases with the Turkish locale and folds Turkish letters to ASCII.
 * Replaces non-alphanumeric characters with spaces, then collapses and trims whitespace.
 */
export function normalizeForMatch(text: string): string {
  return text
    .toLocaleLowerCase("tr-TR")
    .replace(/İ/g, "i")
    .replace(/I/g, "i")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Returns the matching rule index, or -1. A nonempty normalized match must start at a word
 * boundary and pass the kind filter. The default is the longest match. Bank imports use the
 * first match in rule order.
 */
export function matchRule(
  note: string,
  kind: ItemKind,
  rules: readonly ImportRule[],
  priority: "longest" | "first" = "longest",
): number {
  const normalizedNote = normalizeForMatch(note);
  if (normalizedNote === "") return -1;
  let bestIndex = -1;
  let bestLength = 0;
  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i]!;
    if (rule.kind !== undefined && rule.kind !== kind) continue;
    const needle = normalizeForMatch(rule.match);
    if (needle === "") continue;
    if (!occursAtWordStart(normalizedNote, needle)) continue;
    if (priority === "first") return i;
    if (needle.length > bestLength) {
      bestLength = needle.length;
      bestIndex = i;
    }
  }
  return bestIndex;
}

/** Checks whether `needle` starts `haystack` or follows a space in it. */
function occursAtWordStart(haystack: string, needle: string): boolean {
  let from = 0;
  while (from <= haystack.length - needle.length) {
    const index = haystack.indexOf(needle, from);
    if (index < 0) return false;
    if (index === 0 || haystack[index - 1] === " ") return true;
    from = index + 1;
  }
  return false;
}

/** Stop words excluded from merchant keys. */
const MERCHANT_STOP_WORDS = new Set([
  "pos",
  "satis",
  "harcama",
  "odeme",
  "isyeri",
  "no",
  "ref",
  "tr",
  "as",
  "a",
  "s",
  "ltd",
  "sti",
  "tic",
]);

/**
 * Builds a merchant key from the first two normalized words after skipping single characters,
 * numbers, and stop words. Returns "" if no words remain.
 */
export function merchantKey(note: string): string {
  const normalized = normalizeForMatch(note);
  if (normalized === "") return "";
  const picked: string[] = [];
  for (const word of normalized.split(" ")) {
    if (word.length <= 1) continue;
    if (/^\d+$/.test(word)) continue;
    if (MERCHANT_STOP_WORDS.has(word)) continue;
    picked.push(word);
    if (picked.length === 2) break;
  }
  return picked.join(" ");
}

/**
 * Learns the most frequent category per merchant from transactions with a note and category.
 * Ties go to the category used most recently, then to the alphabetically first category.
 */
export function learnFromHistory(transactions: readonly Transaction[]): Map<string, string> {
  const stats = new Map<string, Map<string, { count: number; latest: string }>>();
  for (const tx of transactions) {
    if (!tx.note || !tx.category) continue;
    const key = merchantKey(tx.note);
    if (key === "") continue;
    let byCategory = stats.get(key);
    if (!byCategory) {
      byCategory = new Map();
      stats.set(key, byCategory);
    }
    const entry = byCategory.get(tx.category);
    if (!entry) {
      byCategory.set(tx.category, { count: 1, latest: tx.date });
    } else {
      entry.count += 1;
      if (tx.date > entry.latest) entry.latest = tx.date;
    }
  }
  const result = new Map<string, string>();
  for (const [key, byCategory] of stats) {
    let bestCategory = "";
    let bestCount = -1;
    let bestLatest = "";
    for (const [category, { count, latest }] of byCategory) {
      const better =
        count > bestCount ||
        (count === bestCount &&
          (latest > bestLatest ||
            (latest === bestLatest && category.localeCompare(bestCategory, "tr") < 0)));
      if (better) {
        bestCategory = category;
        bestCount = count;
        bestLatest = latest;
      }
    }
    result.set(key, bestCategory);
  }
  return result;
}

/**
 * Returns new drafts categorized by the first matching rule or, failing that, by merchant history.
 * Drafts without notes stay uncategorized.
 */
export function applyImportRules(
  drafts: readonly BankDraft[],
  rules: readonly ImportRule[],
  history?: Map<string, string>,
): CategorizedDraft[] {
  return drafts.map((draft) => {
    const out: CategorizedDraft = { ...draft };
    if (!draft.note || draft.note.trim() === "") return out;
    const ruleIndex = matchRule(draft.note, draft.kind, rules, "first");
    if (ruleIndex >= 0) {
      out.category = rules[ruleIndex]!.category;
      out.categorySource = ruleIndex;
      return out;
    }
    if (history) {
      const key = merchantKey(draft.note);
      if (key !== "") {
        const category = history.get(key);
        if (category !== undefined && category !== "") {
          out.category = category;
          out.categorySource = "history";
        }
      }
    }
    return out;
  });
}

/**
 * Trims `match` and `category`, drops empty rules, and keeps the first rule for each normalized
 * match and kind. `dropped` counts the rules removed.
 */
export function cleanRules(rules: readonly ImportRule[]): { rules: ImportRule[]; dropped: number } {
  const kept: ImportRule[] = [];
  const seen = new Set<string>();
  for (const rule of rules) {
    const match = rule.match.trim();
    const category = rule.category.trim();
    if (match === "" || category === "") continue;
    const key = `${normalizeForMatch(match)}|${rule.kind ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const cleaned: ImportRule = { match, category };
    if (rule.kind !== undefined) cleaned.kind = rule.kind;
    kept.push(cleaned);
  }
  return { rules: kept, dropped: rules.length - kept.length };
}
