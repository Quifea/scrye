/**
 * Each recurring or one-time item is a Markdown file at `kurallar/<id>.md`.
 * The filename stem is the item ID. Fields live in the frontmatter and notes follow it.
 */
import {
  formatMoneyText,
  validateRule,
  type MonthDay,
  type RecurrenceException,
  type RecurrenceRule,
  type Weekday,
} from "../core";
import {
  intFromText,
  moneyFromText,
  readBool,
  readDate,
  readEnum,
  readInt,
  readMoney,
  readString,
  requireField,
} from "./fieldparse";
import { readIconStyle, writeIconStyle } from "./iconstyle";
import { IssueList } from "./issues";
import { ID_PATTERN, type RuleItem } from "./schema";
import {
  EXCEPTION_FIELDS,
  FREQ_VALUES,
  GROUP_VALUES,
  KIND_VALUES,
  LAST_DAY,
  lookupValue,
  MISSING_DAY_VALUES,
  normalizeWord,
  RULE_FIELDS,
  WEEKDAY_VALUES,
  WEEKEND_VALUES,
  type Lang,
} from "./vocabulary";
import {
  Document,
  isMap,
  isSeq,
  MapFields,
  parseYaml,
  rootMap,
  stringifyYaml,
  writeField,
  YAMLMap,
  YAMLSeq,
  type Node,
} from "./yamlfields";

export interface Frontmatter {
  yaml: string;
  body: string;
  /** Number of lines before the YAML, including the opening `---`. */
  lineOffset: number;
}

/** Splits Markdown into frontmatter and body. Returns null if the opening delimiter is missing. */
export function splitFrontmatter(text: string): Frontmatter | null {
  const src = text.startsWith("﻿") ? text.slice(1) : text;
  const lines = src.split("\n");
  if (lines[0]?.replace(/\r$/, "") !== "---") return null;
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!.replace(/\r$/, "");
    if (line === "---" || line === "...") {
      return {
        yaml: lines.slice(1, i).join("\n") + "\n",
        body: lines.slice(i + 1).join("\n"),
        lineOffset: 1,
      };
    }
  }
  return null;
}

export function ruleIdFromPath(path: string): string {
  const name = path.split("/").pop() ?? path;
  return name.replace(/\.md$/i, "");
}

export interface DecodedRule {
  /** Parsed item, or null on error. Invalid files are skipped and protected from overwrites. */
  item: RuleItem | null;
  issues: IssueList;
}

export function decodeRule(text: string, file: string, lang: Lang): DecodedRule {
  const issues = new IssueList(file);
  const id = ruleIdFromPath(file);
  if (!ID_PATTERN.test(id)) {
    issues.error(
      "Dosya adı küçük harf, rakam, - ve _ olmalı (Türkçe harf ve boşluk yok), ör. kira.md",
    );
  }
  const fm = splitFrontmatter(text);
  if (!fm) {
    issues.error("Dosya `---` satırıyla başlayan bir frontmatter bölümüyle başlamalı", 1);
    return { item: null, issues };
  }
  const yaml = parseYaml(fm.yaml, issues, fm.lineOffset);
  const map = rootMap(yaml, issues);
  if (!map || issues.hasErrors) return { item: null, issues };
  const f = new MapFields(map, RULE_FIELDS, yaml, issues);

  const required = (["name", "kind", "amount", "repeat", "start"] as const)
    .map((k) => requireField(f, k, lang))
    .every(Boolean);
  const name = readString(f, "name");
  const kind = readEnum(f, "kind", KIND_VALUES, lang);
  const amount = readMoney(f, "amount", { positive: true });
  const freq = readEnum(f, "repeat", FREQ_VALUES, lang);
  const start = readDate(f, "start");
  if (!required || issues.hasErrors || !name || !kind || amount === undefined || !freq || !start) {
    return { item: null, issues };
  }

  const rule: RecurrenceRule = { freq, start };
  const every = readInt(f, "every", 1, 1000);
  if (every !== undefined) rule.interval = every;
  const end = readDate(f, "end");
  if (end !== undefined) rule.end = end;
  const count = readInt(f, "count", 1, 100_000);
  if (count !== undefined) rule.count = count;
  const weekend = readEnum(f, "weekend", WEEKEND_VALUES, lang);
  if (weekend !== undefined) rule.weekend = weekend;
  const missingDay = readEnum(f, "missingDay", MISSING_DAY_VALUES, lang);
  if (missingDay !== undefined) rule.missingDay = missingDay;
  readDays(f, rule);
  const group = readEnum(f, "group", GROUP_VALUES, lang);
  const exceptions = readExceptions(f, lang);
  if (exceptions?.length) rule.exceptions = exceptions;

  if (!issues.hasErrors) {
    for (const message of validateRule(rule)) issues.error(message, f.line("repeat"));
  }
  if (issues.hasErrors) return { item: null, issues };

  const item: RuleItem = { id, name, kind, amount, rule, note: fm.body };
  const category = readString(f, "category");
  if (category !== undefined) item.category = category;
  const account = readString(f, "account");
  if (account !== undefined) item.accountId = account;
  if (group !== undefined) item.group = group;
  const style = readIconStyle(f);
  if (style.icon !== undefined) item.icon = style.icon;
  if (style.color !== undefined) item.color = style.color;
  return { item, issues };
}

function readDays(f: MapFields<keyof typeof RULE_FIELDS>, rule: RecurrenceRule): void {
  const entries = f.list("days");
  if (entries === undefined) return;
  const label = f.key("days");
  if (rule.freq === "monthly") {
    const days: MonthDay[] = [];
    for (const e of entries) {
      const word = normalizeWord(e.text);
      if (word === LAST_DAY.tr || word === LAST_DAY.en) {
        days.push("last");
        continue;
      }
      const day = intFromText(e.text, 1, 31, (m) =>
        f.issues.error(`"${label}" ay günü ${m} (ya da "son")`, e.line),
      );
      if (day !== undefined) days.push(day);
    }
    rule.monthDays = days;
  } else if (rule.freq === "weekly") {
    const days: Weekday[] = [];
    for (const e of entries) {
      const fromWord = lookupValue(WEEKDAY_VALUES, e.text);
      const fromNumber = /^[1-7]$/.test(e.text) ? e.text : null;
      const day = fromWord ?? fromNumber;
      if (day === null) {
        f.issues.error(
          `"${label}" hafta günü tanınmadı: "${e.text}" (pzt, sal, car, per, cum, cmt, paz)`,
          e.line,
        );
        continue;
      }
      days.push(Number(day) as Weekday);
    }
    rule.weekdays = days;
  } else {
    f.issues.error(`"${label}" yalnız aylık ve haftalık tekrarda kullanılır`, f.line("days"));
  }
}

function readExceptions(
  f: MapFields<keyof typeof RULE_FIELDS>,
  lang: Lang,
): RecurrenceException[] | undefined {
  const node = f.node("exceptions");
  if (node === undefined) return undefined;
  if (!isSeq(node)) {
    f.issues.error(`"${f.key("exceptions")}" bir liste olmalı`, f.line("exceptions"));
    return undefined;
  }
  const out: RecurrenceException[] = [];
  (node as YAMLSeq<Node>).items.forEach((item, index) => {
    const context = `${index + 1}. istisna`;
    if (!isMap(item)) {
      f.issues.error(`${context} alanlardan oluşmalı`, f.yaml.lineOf(item));
      return;
    }
    const e = new MapFields(
      item as YAMLMap<Node, Node | null>,
      EXCEPTION_FIELDS,
      f.yaml,
      f.issues,
      context,
    );
    if (!requireField(e, "date", lang)) return;
    const date = readDate(e, "date");
    if (date === undefined) return;
    const ex: RecurrenceException = { date };
    const skip = readBool(e, "skip");
    if (skip) ex.skip = true;
    const amountText = e.text("amount");
    if (amountText !== undefined) {
      const amount = moneyFromText(amountText, e.key("amount"), { positive: true }, (m) =>
        f.issues.error(`${context}: ${m}`, e.line("amount")),
      );
      if (amount !== undefined) ex.amount = amount;
    }
    const moveTo = readDate(e, "moveTo");
    if (moveTo !== undefined) ex.moveTo = moveTo;
    out.push(ex);
  });
  return out;
}

/**
 * Writes the item as Markdown with `item.note` as the body. With `previous`, updates the
 * frontmatter in place to preserve field order, comments, and unknown fields.
 */
export function encodeRule(item: RuleItem, lang: Lang, previous?: string): string {
  const issues = new IssueList(item.id);
  const fm = previous !== undefined ? splitFrontmatter(previous) : null;
  if (previous !== undefined && !fm)
    throw new Error("Kalem dosyası bozuk olduğu için yeniden yazılmaz");
  const yaml = parseYaml(fm?.yaml ?? "", issues);
  const map = issues.hasErrors ? null : rootMap(yaml, issues);
  if (!map) throw new Error("Kalem dosyası bozuk olduğu için yeniden yazılmaz");

  const F = RULE_FIELDS;
  const r = item.rule;
  const plain = (v: string | number | undefined) =>
    v === undefined ? undefined : { text: String(v) };
  writeField(map, F.name, lang, plain(item.name));
  writeField(map, F.kind, lang, plain(KIND_VALUES[item.kind][lang]));
  writeField(map, F.amount, lang, { text: formatMoneyText(item.amount), quoted: true });
  writeField(map, F.category, lang, plain(item.category));
  writeField(map, F.account, lang, plain(item.accountId));
  writeField(map, F.repeat, lang, plain(FREQ_VALUES[r.freq][lang]));
  writeField(map, F.start, lang, plain(r.start));
  writeField(map, F.every, lang, r.interval && r.interval > 1 ? plain(r.interval) : undefined);
  const days =
    r.freq === "monthly"
      ? r.monthDays?.map((d) => (d === "last" ? LAST_DAY[lang] : String(d)))
      : r.freq === "weekly"
        ? r.weekdays?.map((d) => WEEKDAY_VALUES[String(d) as keyof typeof WEEKDAY_VALUES][lang])
        : undefined;
  writeField(map, F.days, lang, days ? { list: days } : undefined);
  writeField(map, F.end, lang, plain(r.end));
  writeField(map, F.count, lang, plain(r.count));
  writeField(
    map,
    F.weekend,
    lang,
    r.weekend && r.weekend !== "none" ? plain(WEEKEND_VALUES[r.weekend][lang]) : undefined,
  );
  writeField(
    map,
    F.missingDay,
    lang,
    r.missingDay && r.missingDay !== "clamp"
      ? plain(MISSING_DAY_VALUES[r.missingDay][lang])
      : undefined,
  );
  writeField(map, F.group, lang, item.group ? plain(GROUP_VALUES[item.group][lang]) : undefined);
  writeIconStyle(map, F, lang, { icon: item.icon, color: item.color });
  writeField(
    map,
    F.exceptions,
    lang,
    r.exceptions?.length ? { node: exceptionsNode(map, yaml, r.exceptions, lang) } : undefined,
  );
  return `---\n${stringifyYaml(yaml.doc as Document)}---\n${item.note}`;
}

/** Updates existing exception nodes in place when their dates match. */
function exceptionsNode(
  map: YAMLMap<Node, Node | null>,
  yaml: ReturnType<typeof parseYaml>,
  exceptions: readonly RecurrenceException[],
  lang: Lang,
): YAMLSeq<Node> {
  const scratch = new IssueList("");
  const f = new MapFields(map, RULE_FIELDS, yaml, scratch);
  const old = f.node("exceptions");
  const byDate = new Map<string, YAMLMap<Node, Node | null>>();
  if (old && isSeq(old)) {
    for (const node of (old as YAMLSeq<Node>).items) {
      if (!isMap(node)) continue;
      const m = node as YAMLMap<Node, Node | null>;
      const date = new MapFields(m, EXCEPTION_FIELDS, yaml, scratch).text("date");
      if (date) byDate.set(date, m);
    }
  }
  const seq = new YAMLSeq<Node>();
  for (const ex of exceptions) {
    const node = byDate.get(ex.date) ?? new YAMLMap<Node, Node | null>();
    const E = EXCEPTION_FIELDS;
    writeField(node, E.date, lang, { text: ex.date });
    writeField(node, E.skip, lang, ex.skip ? { text: lang === "tr" ? "evet" : "true" } : undefined);
    writeField(
      node,
      E.amount,
      lang,
      ex.amount !== undefined ? { text: formatMoneyText(ex.amount), quoted: true } : undefined,
    );
    writeField(node, E.moveTo, lang, ex.moveTo ? { text: ex.moveTo } : undefined);
    seq.items.push(node);
  }
  return seq;
}
