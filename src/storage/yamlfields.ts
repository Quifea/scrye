/**
 * YAML yardımcıları: `failsafe` şemasıyla okunur, yani her skaler metin olarak gelir
 * (tutar float'a, tarih Date'e dönüşmez). Satır numaraları LineCounter ile bulunur.
 * Yazarken mevcut Document düzenlenir: yorumlar, alan sırası ve bilinmeyen alanlar korunur.
 */
import {
  Document,
  isMap,
  isPair,
  isScalar,
  isSeq,
  LineCounter,
  parseDocument,
  Scalar,
  YAMLMap,
  YAMLSeq,
  type Node,
  type Pair,
} from "yaml";
import type { IssueList } from "./issues";
import { normalizeWord, type FieldSet, type Lang } from "./vocabulary";

export interface ParsedYaml {
  doc: Document.Parsed;
  /** Düğümün başladığı satır (1'den), dosyadaki konumuyla. */
  lineOf: (node: Node | null | undefined) => number | undefined;
}

/**
 * YAML'ı okur; sözdizimi hatalarını satırlarıyla `issues`'a yazar.
 * `lineOffset`: YAML bir dosyanın ortasından başlıyorsa (frontmatter) önceki satır sayısı.
 */
export function parseYaml(text: string, issues: IssueList, lineOffset = 0): ParsedYaml {
  const lineCounter = new LineCounter();
  const doc = parseDocument(text, {
    schema: "failsafe",
    lineCounter,
    prettyErrors: false,
    uniqueKeys: true,
    keepSourceTokens: false,
  });
  const lineOf = (node: Node | null | undefined) =>
    node?.range ? lineCounter.linePos(node.range[0]).line + lineOffset : undefined;
  for (const err of doc.errors) {
    const line = lineCounter.linePos(err.pos[0]).line + lineOffset;
    issues.error(yamlErrorMessage(err.code, err.message), line);
  }
  return { doc, lineOf };
}

function yamlErrorMessage(code: string, message: string): string {
  switch (code) {
    case "DUPLICATE_KEY":
      return "Aynı alan iki kez yazılmış";
    case "BAD_INDENT":
    case "MISSING_CHAR":
    case "UNEXPECTED_TOKEN":
    case "BLOCK_AS_IMPLICIT_KEY":
    case "MULTILINE_IMPLICIT_KEY":
      return `YAML yazım hatası (girinti, iki nokta ya da parantez): ${message.split("\n")[0]}`;
    default:
      return `YAML okunamadı: ${message.split("\n")[0]}`;
  }
}

/** Bir haritadaki alanları iki dilde tanır, bilinmeyenleri bildirir. */
export class MapFields<K extends string> {
  private readonly found = new Map<K, Pair<Node, Node | null>>();

  constructor(
    readonly map: YAMLMap<Node, Node | null>,
    readonly fields: FieldSet<K>,
    readonly yaml: ParsedYaml,
    readonly issues: IssueList,
    /** Hata mesajında alanı tarif eden ön ek, ör. "istisna 2". */
    readonly context = "",
  ) {
    const prefix = context ? `${context}: ` : "";
    for (const pair of map.items) {
      const keyText = isScalar(pair.key) ? String(pair.key.value) : "";
      const canonical = findField(fields, keyText);
      if (!canonical) {
        issues.warning(
          `${prefix}Bilinmeyen alan "${keyText}" korundu, uygulama kullanmıyor`,
          yaml.lineOf(pair.key),
        );
        continue;
      }
      if (this.found.has(canonical)) {
        const words = fields[canonical];
        issues.error(
          `${prefix}"${words.tr}" ve "${words.en}" aynı alan; yalnız birini yazın`,
          yaml.lineOf(pair.key),
        );
        continue;
      }
      this.found.set(canonical, pair);
    }
  }

  has(field: K): boolean {
    return this.node(field) !== undefined;
  }

  line(field: K): number | undefined {
    const pair = this.found.get(field);
    return pair ? this.yaml.lineOf(pair.key as Node) : this.yaml.lineOf(this.map);
  }

  /** Alanın düğümü; boş değer (ör. `bitis:`) yok sayılır. */
  node(field: K): Node | undefined {
    const value = this.found.get(field)?.value;
    if (!value) return undefined;
    if (isScalar(value) && String(value.value).trim() === "") return undefined;
    return value;
  }

  /** Skaler alanın metni; boşsa ya da yoksa undefined, skaler değilse hata yazar. */
  text(field: K): string | undefined {
    const node = this.node(field);
    if (node === undefined) return undefined;
    if (!isScalar(node)) {
      this.issues.error(
        `${this.prefix}"${this.key(field)}" tek bir değer olmalı, liste ya da alt alan değil`,
        this.line(field),
      );
      return undefined;
    }
    return String(node.value).trim();
  }

  /** Liste alanının elemanları (metin + satır). Tek değer yazılmışsa tek elemanlı liste sayılır. */
  list(field: K): { text: string; line: number | undefined; node: Node }[] | undefined {
    const node = this.node(field);
    if (node === undefined) return undefined;
    if (isScalar(node)) {
      return [{ text: String(node.value).trim(), line: this.line(field), node }];
    }
    if (!isSeq(node)) {
      this.issues.error(`${this.prefix}"${this.key(field)}" bir liste olmalı`, this.line(field));
      return undefined;
    }
    return (node as YAMLSeq<Node>).items.map((item) => ({
      text: isScalar(item) ? String(item.value).trim() : "",
      line: this.yaml.lineOf(item) ?? this.line(field),
      node: item,
    }));
  }

  /** Hata mesajı için alanın dosyada yazıldığı anahtar. */
  key(field: K): string {
    const pair = this.found.get(field);
    return pair && isScalar(pair.key) ? String(pair.key.value) : this.fields[field].tr;
  }

  private get prefix(): string {
    return this.context ? `${this.context}: ` : "";
  }
}

function findField<K extends string>(fields: FieldSet<K>, keyText: string): K | null {
  const word = normalizeWord(keyText);
  for (const [canonical, words] of Object.entries(fields) as [K, { tr: string; en: string }][]) {
    if (words.tr === word || words.en === word) return canonical;
  }
  return null;
}

/** Kök düğümün harita olduğunu doğrular. Boş belge boş harita sayılır. */
export function rootMap(yaml: ParsedYaml, issues: IssueList): YAMLMap<Node, Node | null> | null {
  const contents = yaml.doc.contents;
  if (contents === null || (isScalar(contents) && String(contents.value).trim() === "")) {
    const map = new YAMLMap<Node, Node | null>();
    yaml.doc.contents = map as never;
    return map;
  }
  if (!isMap(contents)) {
    issues.error("Dosya `alan: değer` satırlarından oluşmalı", yaml.lineOf(contents));
    return null;
  }
  return contents as YAMLMap<Node, Node | null>;
}

/** Yazılacak değer: metin, tırnaklı metin (tutar) ya da metin listesi. */
export type YamlValue =
  { text: string; quoted?: boolean } | { list: string[] } | { node: Node } | undefined;

/**
 * Haritada alanı yazar ya da siler. Alan zaten varsa yazıldığı dildeki anahtar ve yeri korunur;
 * yoksa klasörün dilinde sona eklenir. `undefined` alanı siler.
 */
export function writeField(
  map: YAMLMap<Node, Node | null>,
  words: { tr: string; en: string },
  lang: Lang,
  value: YamlValue,
): void {
  const index = map.items.findIndex((pair) => {
    if (!isPair(pair) || !isScalar(pair.key)) return false;
    const word = normalizeWord(String(pair.key.value));
    return word === words.tr || word === words.en;
  });
  if (value === undefined) {
    if (index >= 0) map.items.splice(index, 1);
    return;
  }
  const node = toNode(value);
  if (index >= 0) {
    const pair = map.items[index]!;
    const old = pair.value;
    // Değerin yanındaki satır sonu yorumu korunur.
    if (old && "comment" in old && old.comment && !node.comment) node.comment = old.comment;
    pair.value = node;
  } else {
    map.add({ key: new Scalar(words[lang]), value: node });
  }
}

function toNode(value: Exclude<YamlValue, undefined>): Node {
  if ("node" in value) return value.node;
  if ("list" in value) {
    const seq = new YAMLSeq<Scalar<string>>();
    seq.flow = true;
    for (const item of value.list) seq.items.push(new Scalar(item));
    return seq;
  }
  const scalar = new Scalar(value.text);
  if (value.quoted) scalar.type = Scalar.QUOTE_DOUBLE;
  return scalar;
}

/** Belgeyi metne çevirir; satır sonu LF. */
export function stringifyYaml(doc: Document): string {
  return doc.toString({ lineWidth: 0, flowCollectionPadding: false });
}

export { isMap, isScalar, isSeq, Scalar, YAMLMap, YAMLSeq, Document };
export type { Node };
