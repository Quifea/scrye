/** Renames a category in a folder snapshot without writing to disk. */
import {
  CONFIG_FIELDS,
  CONFIG_FILE,
  decodeConfig,
  IssueList,
  normalizeWord,
  PATHS,
  IMPORT_RULE_FIELDS,
  QUICK_TEMPLATE_FIELDS,
  RULE_FIELDS,
  splitFrontmatter,
  TRANSACTION_FIELDS,
} from "@/storage";
import { CsvError, formatCsvCell, parseCsv } from "@/storage/csv";
import { monthFromPath } from "@/storage/transactions";
import {
  isMap,
  isScalar,
  MapFields,
  parseYaml,
  rootMap,
  stringifyYaml,
  writeField,
  type Node,
} from "@/storage/yamlfields";
import { UNCATEGORIZED } from "./ledger";
import { defaultCategories } from "./model";
import { isOtherCategory } from "./monthSummary";

const key = (name: string) => name.trim().normalize("NFC").toLocaleLowerCase("tr");

export function reservedCategory(name: string): boolean {
  return isOtherCategory(name.trim()) || key(name) === key(UNCATEGORIZED);
}

export interface CategoryRename {
  kind: "ready";
  name: string;
  files: Record<string, string>;
  items: number;
  transactions: number;
  budgets: number;
  templates: number;
  importRules: number;
}

type Result = CategoryRename | { kind: "noop" | "reserved" | "collision" | "invalid" };

interface Edit {
  start: number;
  end: number;
  value: string;
}

/** Offsets refer to the original text, preserving untouched bytes such as BOM and CRLF. */
function apply(text: string, edits: Edit[]): string {
  let result = "";
  let cursor = 0;
  for (const { start, end, value } of edits.sort((a, b) => a.start - b.start)) {
    result += text.slice(cursor, start) + value;
    cursor = end;
  }
  return result + text.slice(cursor);
}

function transactionEdits(
  text: string,
  matches: (cell: string) => boolean,
  name: string,
): Edit[] | null {
  const changes: Edit[] = [];
  const words = TRANSACTION_FIELDS.category;
  let category = -1;
  try {
    parseCsv(text, (cell, row, column, start, end) => {
      if (row === 0) {
        const word = normalizeWord(cell);
        if (word === words.tr || word === words.en) category = column;
      } else if (column === category && matches(cell) && cell !== name) {
        changes.push({ start, end, value: formatCsvCell(name) });
      }
    });
  } catch (error) {
    if (error instanceof CsvError) return null;
    throw error;
  }
  return changes;
}

export function planCategoryRename(
  base: Readonly<Record<string, string>>,
  oldName: string,
  input: string,
): Result {
  const name = input.trim();
  if (!name || name === oldName) return { kind: "noop" };
  if (reservedCategory(oldName) || reservedCategory(name)) return { kind: "reserved" };
  const oldKey = key(oldName);
  const newKey = key(name);
  let collision = false;
  const matches = (text: string) => {
    const k = key(text);
    if (k === oldKey) return true;
    if (k === newKey) collision = true;
    return false;
  };
  const plan: CategoryRename = {
    kind: "ready",
    name,
    files: {},
    items: 0,
    transactions: 0,
    budgets: 0,
    templates: 0,
    importRules: 0,
  };
  const source = base[CONFIG_FILE];
  if (source === undefined) return { kind: "invalid" };
  const { config, issues } = decodeConfig(source);
  if (issues.hasErrors) return { kind: "invalid" };
  const { lang } = config;

  // Replace only the scalar value. Quoting preserves YAML punctuation in the new name.
  function rename(node: Node | undefined, edits: Edit[], offset = 0) {
    if (!isScalar(node) || !node.range || !matches(String(node.value)) || node.value === name)
      return false;
    const [start, end] = node.range;
    node.value = name;
    let value = JSON.stringify(name);
    if (node.type === "BLOCK_LITERAL" || node.type === "BLOCK_FOLDED") {
      if (node.comment) value += " #" + node.comment;
      value += "\n";
    }
    edits.push({ start: start + offset, end: end + offset, value });
    return true;
  }

  const yaml = parseYaml(source, issues);
  const map = rootMap(yaml, issues)!;
  const fields = new MapFields(map, CONFIG_FIELDS, yaml, issues);
  const edits: Edit[] = [];
  for (const { node } of fields.list("categories") ?? []) rename(node, edits);
  for (const field of ["budgets", "categoryIcons"] as const) {
    const group = fields.node(field);
    if (!isMap<Node, Node | null>(group)) continue;
    const keys = group.items
      .map((pair) => pair.key)
      .filter((node) => isScalar(node) && matches(String(node.value)));
    // Renaming equivalent keys to the same spelling would make the YAML invalid.
    if (keys.length > 1) return { kind: "collision" };
    if (rename(keys[0], edits) && field === "budgets") plan.budgets++;
  }
  for (const { node } of fields.list("quickTemplates") ?? []) {
    if (!isMap<Node, Node | null>(node)) continue;
    const template = new MapFields(node, QUICK_TEMPLATE_FIELDS, yaml, issues);
    if (rename(template.node("category"), edits)) plan.templates++;
  }
  for (const { node } of fields.list("importRules") ?? []) {
    if (!isMap<Node, Node | null>(node)) continue;
    const rule = new MapFields(node, IMPORT_RULE_FIELDS, yaml, issues);
    if (rename(rule.node("category"), edits)) plan.importRules++;
  }

  // Persist the built-in list only when one of its entries changes. Extra names are still
  // read from transactions and do not require a settings write.
  const defaults = config.categories === undefined ? defaultCategories(lang) : [];
  const categories = defaults.map((c) => (matches(c) ? name : c));
  if (collision) return { kind: "collision" };
  if (categories.some((c, i) => c !== defaults[i])) {
    if (!map.flow && map.range && !map.has(fields.key("categories"))) {
      const end = map.range[1];
      const newline = source.includes("\r\n") ? "\r\n" : "\n";
      const prefix = source[end - 1] === "\n" ? "" : newline;
      const value =
        prefix + CONFIG_FIELDS.categories[lang] + ": " + JSON.stringify(categories) + newline;
      edits.push({ start: end, end, value });
    } else {
      writeField(map, CONFIG_FIELDS.categories, lang, { list: categories });
      plan.files[CONFIG_FILE] = stringifyYaml(yaml.doc);
    }
  }
  if (edits.length && plan.files[CONFIG_FILE] === undefined) {
    plan.files[CONFIG_FILE] = apply(source, edits);
  }
  if (plan.files[CONFIG_FILE] && decodeConfig(plan.files[CONFIG_FILE]).issues.hasErrors) {
    return { kind: "invalid" };
  }

  const rules = PATHS.rulesDir[lang] + "/";
  const transactions = PATHS.transactionsDir[lang] + "/";
  for (const [path, text] of Object.entries(base)) {
    if (path.startsWith(rules) && /^[^/]+\.md$/i.test(path.slice(rules.length))) {
      const front = splitFrontmatter(text);
      if (!front) return { kind: "invalid" };
      const errors = new IssueList(path);
      const doc = parseYaml(front.yaml, errors);
      const root = rootMap(doc, errors);
      if (!root || errors.hasErrors) return { kind: "invalid" };
      const rule = new MapFields(root, RULE_FIELDS, doc, errors);
      const changes: Edit[] = [];
      if (rename(rule.node("category"), changes, text.indexOf("\n") + 1)) {
        plan.items++;
        plan.files[path] = apply(text, changes);
      }
    } else if (path.startsWith(transactions) && monthFromPath(path) !== null) {
      // Match only the monthly file paths recognized by the loader (islemler/YYYY/YYYY-MM.csv).
      const changes = transactionEdits(text, matches, name);
      if (!changes) return { kind: "invalid" };
      if (changes.length) {
        plan.transactions += changes.length;
        plan.files[path] = apply(text, changes);
      }
    }
  }
  if (collision) return { kind: "collision" };
  return Object.keys(plan.files).length ? plan : { kind: "noop" };
}
