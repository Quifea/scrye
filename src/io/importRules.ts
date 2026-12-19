/**
 * Banka ekstresi içe aktarımında açıklamaya göre kategori öneren kurallar ve geçmiş öğrenimi.
 *
 * Kural eşleşmesi Türkçe küçük harfe duyarlıdır; noktalama ve fazla boşluklar sadeleştirilir,
 * kural yalnızca kelime başında eşleşir. Geçmiş işlemlerden "satıcı anahtarı" çıkarılarak
 * en sık kullanılan kategori öğrenilir.
 */
import type { ItemKind } from "../core";
import type { Transaction } from "../storage";
import type { BankDraft } from "./bankcsv";

/** Tek kullanıcı kuralı: açıklama `match` içeriyorsa `category` atanır. */
export interface ImportRule {
  /** Kullanıcının yazdığı metin, ör. "migros". */
  match: string;
  /** Atanacak kategori, ör. "Market". */
  category: string;
  /** Verilirse kural yalnızca bu türdeki taslaklara uygulanır. */
  kind?: ItemKind;
}

export interface CategorizedDraft extends BankDraft {
  category?: string;
  /** Eşleşen kuralın sırası ya da geçmiş işlemlerden doldurulduysa "history". */
  categorySource?: number | "history";
}

/**
 * Eşleştirme için metni sadeleştirir: Türkçe küçük harf (`tr-TR`), Türkçe harfler ASCII'ye
 * (ı→i, ş→s, ğ→g, ü→u, ö→o, ç→c; İ/I doğru biçimde), harf ya da rakam olmayan her karakter
 * boşluğa dönüşür, boşluklar teke iner ve baştaki/sondaki boşluklar atılır.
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
 * Eşleşen kuralın sırasını, yoksa -1 döner. Bir kural, normalize edilmiş `match` boş değilse ve
 * normalize edilmiş `note` içinde kelime başında (dizgi başı ya da boşlukla önceleyen) geçiyorsa
 * eşleşir. Varsayılan olarak en uzun eşleşme, banka içe aktarımında ilk eşleşme kazanır.
 * `kind` filtresi uygulanır.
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

/** `needle`, `haystack` içinde dizgi başında ya da bir boşluktan sonra geçiyor mu? */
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

/** Satıcı anahtarı çıkarılırken atlanan gürültü kelimeleri. */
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
 * Bir açıklamadan satıcı anahtarı çıkarır: normalize edilmiş notun tek karakterli, tamamen
 * rakam ve durak listesindeki kelimeleri atlanır, ilk iki kalan kelime boşlukla birleştirilir.
 * Hiç kelime kalmazsa "" döner.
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
 * Geçmiş işlemlerden öğrenir: hem `note` hem `category` taşıyan her işlem için satıcı anahtarı
 * hesaplanır ve anahtar → en sık kategori eşlemesi döner. Eşitlikte en güncel tarihli kategori,
 * o da eşitse alfabetik olarak önce gelen kazanır.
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
 * Önce kuralları uygular; kural eşleşmezse ve `history` verilmişse
 * `history.get(merchantKey(note))` kullanılır. Notu olmayan taslaklara kategori atanmaz.
 * Girdi değiştirilmez; yeni nesneler döner.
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
 * Kullanıcı dosyasından gelen kural listesini doğrular: kırpıldıktan sonra `match` ya da
 * `category` boş olanları atar, ikisini de kırpar, aynı normalize `match` ve aynı `kind`a sahip
 * tekrarları (ilkini tutarak) çıkarır. `dropped`: atılan kural sayısı.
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
