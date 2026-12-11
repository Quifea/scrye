/** `hesaplar.yaml`: nakit, banka ve kart hesapları. */
import { formatMoneyText } from "../core";
import { readDate, readEnum, readInt, readMoney, readString, requireField } from "./fieldparse";
import { IssueList } from "./issues";
import { ID_PATTERN, type Account } from "./schema";
import { ACCOUNT_FIELDS, ACCOUNT_TYPE_VALUES, ACCOUNTS_ROOT, type Lang } from "./vocabulary";
import {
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

export interface DecodedAccounts {
  accounts: Account[];
  issues: IssueList;
}

export function decodeAccounts(text: string, file: string, lang: Lang): DecodedAccounts {
  const issues = new IssueList(file);
  const accounts: Account[] = [];
  const yaml = parseYaml(text, issues);
  const map = rootMap(yaml, issues);
  if (!map || issues.hasErrors) return { accounts, issues };
  const root = new MapFields(map, ACCOUNTS_ROOT, yaml, issues);
  const list = root.node("accounts");
  if (list === undefined) return { accounts, issues };
  if (!isSeq(list)) {
    issues.error(
      `"${root.key("accounts")}" bir liste olmalı (her hesap "- " ile)`,
      root.line("accounts"),
    );
    return { accounts, issues };
  }

  const seen = new Set<string>();
  (list as YAMLSeq<Node>).items.forEach((item, index) => {
    const context = `${index + 1}. hesap`;
    if (!isMap(item)) {
      issues.error(`${context} alanlardan oluşmalı`, yaml.lineOf(item));
      return;
    }
    const before = issues.items.length;
    const f = new MapFields(
      item as YAMLMap<Node, Node | null>,
      ACCOUNT_FIELDS,
      yaml,
      issues,
      context,
    );
    const ok = (["id", "name", "type"] as const)
      .map((k) => requireField(f, k, lang))
      .every(Boolean);
    const id = readString(f, "id");
    if (id !== undefined && !ID_PATTERN.test(id)) {
      issues.error(`${context}: id küçük harf, rakam, - ve _ olmalı: "${id}"`, f.line("id"));
    } else if (id !== undefined && seen.has(id)) {
      issues.error(`${context}: "${id}" id'si iki kez kullanılmış`, f.line("id"));
    }
    const account: Account = {
      id: id ?? "",
      name: readString(f, "name") ?? "",
      type: readEnum(f, "type", ACCOUNT_TYPE_VALUES, lang) ?? "cash",
    };
    const opening = readMoney(f, "openingBalance");
    if (opening !== undefined) account.openingBalance = opening;
    const openingDate = readDate(f, "openingDate");
    if (openingDate !== undefined) account.openingDate = openingDate;
    const statementDay = readInt(f, "statementDay", 1, 31);
    if (statementDay !== undefined) account.statementDay = statementDay;
    const dueDay = readInt(f, "dueDay", 1, 31);
    if (dueDay !== undefined) account.dueDay = dueDay;

    const failed = issues.items.slice(before).some((i) => i.severity === "error");
    if (ok && !failed) {
      seen.add(account.id);
      accounts.push(account);
    }
  });
  return { accounts, issues };
}

/**
 * Hesap listesini yazar. Var olan hesabın düğümü id ile bulunup yerinde güncellenir
 * (yorum ve bilinmeyen alan korunur); listede olmayan hesap silinir, yenisi sona eklenir.
 */
export function encodeAccounts(
  accounts: readonly Account[],
  lang: Lang,
  previous?: string,
): string {
  const issues = new IssueList("hesaplar");
  const yaml = parseYaml(previous ?? "", issues);
  const map = issues.hasErrors ? null : rootMap(yaml, issues);
  if (!map) throw new Error("Hesap dosyası bozuk olduğu için yeniden yazılmaz");

  const root = new MapFields(map, ACCOUNTS_ROOT, yaml, issues);
  const oldList = root.node("accounts");
  const oldById = new Map<string, YAMLMap<Node, Node | null>>();
  if (oldList && isSeq(oldList)) {
    for (const item of (oldList as YAMLSeq<Node>).items) {
      if (!isMap(item)) continue;
      const f = new MapFields(
        item as YAMLMap<Node, Node | null>,
        ACCOUNT_FIELDS,
        yaml,
        new IssueList(""),
      );
      const id = f.text("id");
      if (id) oldById.set(id, item as YAMLMap<Node, Node | null>);
    }
  }

  const seq = oldList && isSeq(oldList) ? (oldList as YAMLSeq<Node>) : new YAMLSeq<Node>();
  seq.items = accounts.map((account) => {
    const node = oldById.get(account.id) ?? new YAMLMap<Node, Node | null>();
    writeAccount(node, account, lang);
    return node;
  });
  writeField(map, ACCOUNTS_ROOT.accounts, lang, { node: seq });
  return stringifyYaml(yaml.doc);
}

function writeAccount(node: YAMLMap<Node, Node | null>, a: Account, lang: Lang): void {
  const F = ACCOUNT_FIELDS;
  const money = (v: number | undefined) =>
    v === undefined ? undefined : { text: formatMoneyText(v), quoted: true };
  const plain = (v: string | number | undefined) =>
    v === undefined ? undefined : { text: String(v) };
  writeField(node, F.id, lang, plain(a.id));
  writeField(node, F.name, lang, plain(a.name));
  writeField(node, F.type, lang, plain(ACCOUNT_TYPE_VALUES[a.type][lang]));
  writeField(node, F.openingBalance, lang, money(a.openingBalance));
  writeField(node, F.openingDate, lang, plain(a.openingDate));
  writeField(node, F.statementDay, lang, plain(a.statementDay));
  writeField(node, F.dueDay, lang, plain(a.dueDay));
}
