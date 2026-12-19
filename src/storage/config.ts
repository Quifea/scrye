/**
 * `scrye.yaml`: klasörün dili, şema sürümü, nick, para birimi, değişken bütçe, kategoriler ve
 * kategori bütçeleri.
 */
import { formatMoneyText, type Kurus } from "../core";
import { normalizeForMatch, type ImportRule } from "../io/importRules";
import { moneyFromText, readDate, readEnum, readInt, readMoney, readString } from "./fieldparse";
import { isEmptyStyle, readIconStyle, writeIconStyle } from "./iconstyle";
import { IssueList } from "./issues";
import {
  CUSTOM_ICON_ID,
  SCHEMA_VERSION,
  type IconStyle,
  type QuickTemplate,
  type RangeCalendar,
  type RangeSpec,
  type ScryeConfig,
} from "./schema";
import {
  CONFIG_FIELDS,
  CONFIG_FILE,
  DEFAULT_LANG,
  ICON_STYLE_FIELDS,
  IMPORT_RULE_FIELDS,
  LANGS,
  normalizeWord,
  PAY_METHOD_VALUES,
  QUICK_TEMPLATE_FIELDS,
  RANGE_CALENDAR_FIELDS,
  RANGE_KIND_VALUES,
  type Lang,
} from "./vocabulary";
import {
  isMap,
  isScalar,
  isSeq,
  MapFields,
  parseYaml,
  rootMap,
  Scalar,
  stringifyYaml,
  writeField,
  YAMLMap,
  YAMLSeq,
  type Node,
  type ParsedYaml,
  type YamlValue,
} from "./yamlfields";

export interface DecodedConfig {
  config: ScryeConfig;
  issues: IssueList;
  /** Dosyadaki şema sürümü bu uygulamadan yeni: klasör salt okunur. */
  tooNew: boolean;
}

export function defaultConfig(lang: Lang = DEFAULT_LANG): ScryeConfig {
  return { version: SCHEMA_VERSION, lang, currency: "TRY" };
}

export function decodeConfig(text: string, schemaVersion = SCHEMA_VERSION): DecodedConfig {
  const issues = new IssueList(CONFIG_FILE);
  const config = defaultConfig();
  const yaml = parseYaml(text, issues);
  const map = rootMap(yaml, issues);
  if (!map || issues.hasErrors) return { config, issues, tooNew: false };
  const f = new MapFields(map, CONFIG_FIELDS, yaml, issues);

  const langText = f.text("lang");
  if (langText !== undefined) {
    const lang = normalizeWord(langText);
    if ((LANGS as string[]).includes(lang)) config.lang = lang as Lang;
    else issues.error(`"${f.key("lang")}" tr ya da en olmalı: "${langText}"`, f.line("lang"));
  }

  let tooNew = false;
  const version = readInt(f, "version", 1, 1_000_000);
  if (version === undefined) {
    if (!f.has("version")) {
      issues.warning(`"${CONFIG_FIELDS.version[config.lang]}" yok; ${SCHEMA_VERSION} sayıldı`);
    }
  } else {
    config.version = version;
    if (version > schemaVersion) {
      tooNew = true;
      issues.error(
        `Klasör şema sürümü ${version}, bu uygulama en çok ${schemaVersion} biliyor. ` +
          "Scrye'yi güncelleyin; o zamana kadar klasör salt okunur açılır.",
        f.line("version"),
      );
    }
  }

  const nick = readString(f, "nick");
  if (nick !== undefined) config.nick = nick;
  const currency = f.text("currency");
  if (currency !== undefined) {
    if (/^[A-Z]{3}$/.test(currency)) config.currency = currency;
    else issues.error(`"${f.key("currency")}" üç büyük harf olmalı (ör. TRY)`, f.line("currency"));
  }
  const budget = readMoney(f, "variableBudget", { positive: true });
  if (budget !== undefined) config.variableBudget = budget;
  const cats = f.list("categories");
  if (cats !== undefined) {
    const seen = new Set<string>();
    config.categories = [];
    for (const c of cats) {
      const name = c.text.trim();
      if (!name) continue;
      const key = name.toLocaleLowerCase("tr");
      if (seen.has(key)) {
        issues.warning(`"${f.key("categories")}" içinde "${name}" iki kez var`, c.line);
        continue;
      }
      seen.add(key);
      config.categories.push(name);
    }
  }

  const budgets = readBudgets(f);
  if (budgets) config.budgets = budgets;
  const icons = readCategoryIcons(f);
  if (icons) config.categoryIcons = icons;
  const buffer = readMoney(f, "buffer", { positive: true });
  if (buffer !== undefined) config.buffer = buffer;
  const calendars = readRangeCalendars(f, config.lang);
  if (calendars) config.rangeCalendars = calendars;
  const custom = readCustomIcons(f);
  if (custom) config.customIcons = custom;
  const templates = readQuickTemplates(f, config.lang);
  if (templates) config.quickTemplates = templates;
  const rules = readImportRules(f, config.lang);
  if (rules) config.importRules = rules;

  return { config, issues, tooNew };
}

/** Bozuk bir kural diğer kuralların okunmasını veya ayarların kaydedilmesini engellemez. */
function readImportRules(
  f: MapFields<keyof typeof CONFIG_FIELDS>,
  lang: Lang,
): ImportRule[] | undefined {
  const node = f.node("importRules");
  if (!node) return undefined;
  const label = f.key("importRules");
  if (!isSeq<Node>(node)) {
    f.issues.warning(`"${label}" bir liste olmalı, yok sayıldı`, f.line("importRules"));
    return undefined;
  }
  const rules: ImportRule[] = [];
  node.items.forEach((item, i) => {
    const context = `${label} ${i + 1}`;
    const line = f.yaml.lineOf(item);
    if (!isMap(item)) {
      f.issues.warning(`${context}: { icerir, kategori } biçiminde olmalı, yok sayıldı`, line);
      return;
    }
    const local = new IssueList(CONFIG_FILE);
    const g = new MapFields(
      item as YAMLMap<Node, Node | null>,
      IMPORT_RULE_FIELDS,
      f.yaml,
      local,
      context,
    );
    const match = readString(g, "match");
    const category = readString(g, "category");
    for (const issue of local.items) f.issues.warning(issue.message, issue.line);
    if (local.hasErrors) return;
    if (!match || !normalizeForMatch(match) || !category) {
      const field = category ? "match" : "category";
      f.issues.warning(
        `${context}: "${g.fields[field][lang]}" eksik veya geçersiz, yok sayıldı`,
        line,
      );
      return;
    }
    rules.push({ match, category });
  });
  return rules;
}

function importRulesNode(rules: readonly ImportRule[], lang: Lang): YAMLSeq<Node> {
  const seq = new YAMLSeq<Node>();
  for (const rule of rules) {
    const m = flowMap();
    writeField(m, IMPORT_RULE_FIELDS.match, lang, { text: rule.match, quoted: true });
    writeField(m, IMPORT_RULE_FIELDS.category, lang, { text: rule.category, quoted: true });
    seq.items.push(m);
  }
  return seq;
}

/**
 * `hizli_sablonlar:` listesi: her eleman `{ ad, tutar [, kategori] [, odeme] }`. Kolaylık alanı
 * olduğu için okunamayan şablon hata değil uyarıyla atlanır; klasör yine açılır.
 */
function readQuickTemplates(
  f: MapFields<keyof typeof CONFIG_FIELDS>,
  lang: Lang,
): QuickTemplate[] | undefined {
  const items = f.list("quickTemplates");
  if (items === undefined) return undefined;
  const label = f.key("quickTemplates");
  const out: QuickTemplate[] = [];
  items.forEach((item, i) => {
    const context = `${label} ${i + 1}`;
    if (!isMap(item.node)) {
      f.issues.warning(
        `${context}: { ad, tutar } biçiminde olmalı (ör. { ad: Kahve, tutar: "90.00" }); yok sayıldı`,
        item.line,
      );
      return;
    }
    const local = new IssueList(CONFIG_FILE);
    const g = new MapFields(
      item.node as YAMLMap<Node, Node | null>,
      QUICK_TEMPLATE_FIELDS,
      f.yaml,
      local,
      context,
    );
    const name = readString(g, "name")?.trim();
    const amount = readMoney(g, "amount", { positive: true });
    const category = readString(g, "category")?.trim() || undefined;
    const method = readEnum(g, "method", PAY_METHOD_VALUES, lang);
    if (!name) local.error(`"${g.fields.name[lang]}" alanı eksik`, item.line);
    else if (amount === undefined && !g.has("amount"))
      local.error(`"${g.fields.amount[lang]}" alanı eksik`, item.line);
    for (const { message, line } of local.items) {
      f.issues.warning(message.startsWith(context) ? message : `${context}: ${message}`, line);
    }
    if (!name || amount === undefined || local.hasErrors) return;
    const t: QuickTemplate = { name, amount };
    if (category) t.category = category;
    if (method) t.method = method;
    out.push(t);
  });
  return out;
}

/** Şablon listesini yazılacak düğüme çevirir: her şablon tek satırlık eşlem. */
function quickTemplatesNode(templates: readonly QuickTemplate[], lang: Lang): YAMLSeq<Node> {
  const seq = new YAMLSeq<Node>();
  const F = QUICK_TEMPLATE_FIELDS;
  for (const t of templates) {
    const m = flowMap();
    m.add({ key: new Scalar(F.name[lang]), value: new Scalar(t.name) });
    const amount = new Scalar(formatMoneyText(t.amount));
    amount.type = Scalar.QUOTE_DOUBLE;
    m.add({ key: new Scalar(F.amount[lang]), value: amount });
    if (t.category) m.add({ key: new Scalar(F.category[lang]), value: new Scalar(t.category) });
    if (t.method)
      m.add({
        key: new Scalar(F.method[lang]),
        value: new Scalar(PAY_METHOD_VALUES[t.method][lang]),
      });
    seq.items.push(m);
  }
  return seq;
}

/**
 * `takvimler:` listesi: her eleman `{ ad, tur, gun | baslangic [, bitis] }`. Yalnız görünüş
 * olduğu için okunamayan takvim hata değil uyarıyla atlanır; klasör yine açılır.
 */
function readRangeCalendars(
  f: MapFields<keyof typeof CONFIG_FIELDS>,
  lang: Lang,
): RangeCalendar[] | undefined {
  const items = f.list("rangeCalendars");
  if (items === undefined) return undefined;
  const label = f.key("rangeCalendars");
  const out: RangeCalendar[] = [];
  items.forEach((item, i) => {
    const context = `${label} ${i + 1}`;
    if (!isMap(item.node)) {
      f.issues.warning(
        `${context}: { ad, tur, gun } biçiminde olmalı (ör. { ad: Maaş dönemi, tur: aylik, gun: 15 }); yok sayıldı`,
        item.line,
      );
      return;
    }
    // Uyarılar ayrı listede toplanır, hata olsa bile yalnız uyarı olarak ana listeye geçer.
    const local = new IssueList(CONFIG_FILE);
    const g = new MapFields(
      item.node as YAMLMap<Node, Node | null>,
      RANGE_CALENDAR_FIELDS,
      f.yaml,
      local,
      context,
    );
    const name = readString(g, "name") ?? "";
    const kind = readEnum(g, "kind", RANGE_KIND_VALUES, lang);
    let spec: RangeSpec | undefined;
    if (kind === "monthly") {
      const day = readInt(g, "day", 1, 31);
      if (day !== undefined) spec = { kind, day };
      else if (!g.has("day"))
        local.error(`${context}: "${g.fields.day[lang]}" alanı eksik`, item.line);
    } else if (kind === "biweekly") {
      const anchor = readDate(g, "start");
      if (anchor !== undefined) spec = { kind, anchor };
      else if (!g.has("start"))
        local.error(`${context}: "${g.fields.start[lang]}" alanı eksik`, item.line);
    } else if (kind === "custom") {
      const start = readDate(g, "start");
      const end = readDate(g, "end");
      if (start !== undefined && end !== undefined) {
        spec = start <= end ? { kind, start, end } : { kind, start: end, end: start };
      } else if (!g.has("start") || !g.has("end")) {
        local.error(`${context}: başlangıç ve bitiş tarihi gerekli`, item.line);
      }
    } else if (!g.has("kind")) {
      local.error(`${context}: "${g.fields.kind[lang]}" alanı eksik`, item.line);
    }
    for (const { message, line } of local.items) {
      f.issues.warning(message.startsWith(context) ? message : `${context}: ${message}`, line);
    }
    if (spec) out.push({ name, spec });
  });
  return out;
}

/**
 * `ozel_simgeler:` eşlemi: ad → SVG metni. Adı kurala uymayan ya da SVG içermeyen satır
 * uyarıyla atlanır. SVG burada doğrulanmaz; arayüz her çizimde beyaz listeden yeniden kurar.
 */
function readCustomIcons(
  f: MapFields<keyof typeof CONFIG_FIELDS>,
): Record<string, string> | undefined {
  const node = f.node("customIcons");
  if (node === undefined) return undefined;
  const label = f.key("customIcons");
  if (!isMap(node)) {
    f.issues.warning(
      `"${label}" ad: "<svg…>" satırlarından oluşmalı; yok sayıldı`,
      f.line("customIcons"),
    );
    return undefined;
  }
  const out: Record<string, string> = {};
  for (const pair of (node as YAMLMap<Node, Node | null>).items) {
    const keyNode = pair.key as Node;
    const line = f.yaml.lineOf(keyNode) ?? f.line("customIcons");
    const id = isScalar(keyNode) ? String(keyNode.value).trim() : "";
    const value = pair.value;
    const svg = value && isScalar(value) ? String(value.value).trim() : "";
    if (!CUSTOM_ICON_ID.test(id) || !svg.startsWith("<svg")) {
      f.issues.warning(
        `"${label}" içinde "${id}" okunamadı (ad küçük harf/rakam/tire, değer <svg…>)`,
        line,
      );
      continue;
    }
    out[id] = svg;
  }
  return Object.keys(out).length ? out : undefined;
}

function customIconsNode(icons: Record<string, string>): YAMLMap<Node, Node | null> {
  const node = new YAMLMap<Node, Node | null>();
  for (const [id, svg] of Object.entries(icons)) {
    const value = new Scalar(svg);
    value.type = Scalar.QUOTE_SINGLE;
    node.add({ key: new Scalar(id), value });
  }
  return node;
}

/** Ek takvim listesini yazılacak düğüme çevirir: her takvim tek satırlık eşlem. */
function rangeCalendarsNode(calendars: readonly RangeCalendar[], lang: Lang): YAMLSeq<Node> {
  const seq = new YAMLSeq<Node>();
  const F = RANGE_CALENDAR_FIELDS;
  for (const { name, spec } of calendars) {
    const m = flowMap();
    if (name) m.add({ key: new Scalar(F.name[lang]), value: new Scalar(name) });
    m.add({ key: new Scalar(F.kind[lang]), value: new Scalar(RANGE_KIND_VALUES[spec.kind][lang]) });
    if (spec.kind === "monthly") {
      m.add({ key: new Scalar(F.day[lang]), value: new Scalar(String(spec.day)) });
    } else if (spec.kind === "biweekly") {
      m.add({ key: new Scalar(F.start[lang]), value: new Scalar(spec.anchor) });
    } else {
      m.add({ key: new Scalar(F.start[lang]), value: new Scalar(spec.start) });
      m.add({ key: new Scalar(F.end[lang]), value: new Scalar(spec.end) });
    }
    seq.items.push(m);
  }
  return seq;
}

/**
 * `butceler:` eşlemi: kategori adı → tutar metni. Anahtar olduğu gibi alınır (Türkçe harf ve
 * boşluk olabilir). Geçersiz tutar satırıyla hata; aynı kategori iki kez (büyük/küçük harf
 * farkıyla) uyarıyla atlanır. Hiç geçerli sınır yoksa undefined.
 */
function readBudgets(f: MapFields<keyof typeof CONFIG_FIELDS>): Record<string, Kurus> | undefined {
  const node = f.node("budgets");
  if (node === undefined) return undefined;
  const label = f.key("budgets");
  if (!isMap(node)) {
    f.issues.error(
      `"${label}" kategori: tutar satırlarından oluşmalı (ör. Market: "4000.00")`,
      f.line("budgets"),
    );
    return undefined;
  }
  const out: Record<string, Kurus> = {};
  const seen = new Set<string>();
  for (const pair of (node as YAMLMap<Node, Node | null>).items) {
    const keyNode = pair.key as Node;
    const line = f.yaml.lineOf(keyNode) ?? f.line("budgets");
    const name = isScalar(keyNode) ? String(keyNode.value).trim() : "";
    if (!name) {
      f.issues.error(`"${label}" içinde kategori adı boş ya da geçersiz`, line);
      continue;
    }
    const value = pair.value;
    if (!value || (isScalar(value) && String(value.value).trim() === "")) continue;
    if (!isScalar(value)) {
      f.issues.error(`"${label}" içinde "${name}" tek bir tutar olmalı`, line);
      continue;
    }
    const amount = moneyFromText(
      String(value.value).trim(),
      `${label}: ${name}`,
      { positive: true },
      (m) => f.issues.error(m, line),
    );
    if (amount === undefined) continue;
    const key = name.toLocaleLowerCase("tr");
    if (seen.has(key)) {
      f.issues.warning(`"${label}" içinde "${name}" iki kez var`, line);
      continue;
    }
    seen.add(key);
    out[name] = amount;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * `kategori_simgeleri:` eşlemi: kategori adı → `{ simge, renk }`. Yalnız görünüş olduğu için
 * yanlış yazım hata değil uyarıdır (bkz. iconstyle.ts); aynı kategori iki kez (büyük/küçük harf
 * farkıyla) uyarıyla atlanır. Hiç geçerli seçim yoksa undefined.
 */
function readCategoryIcons(
  f: MapFields<keyof typeof CONFIG_FIELDS>,
): Record<string, IconStyle> | undefined {
  const node = f.node("categoryIcons");
  if (node === undefined) return undefined;
  const label = f.key("categoryIcons");
  if (!isMap(node)) {
    f.issues.warning(
      `"${label}" kategori: { simge, renk } satırlarından oluşmalı (ör. Market: { simge: 🛒, renk: yesil }); yok sayıldı`,
      f.line("categoryIcons"),
    );
    return undefined;
  }
  const out: Record<string, IconStyle> = {};
  const seen = new Set<string>();
  for (const pair of (node as YAMLMap<Node, Node | null>).items) {
    const keyNode = pair.key as Node;
    const line = f.yaml.lineOf(keyNode) ?? f.line("categoryIcons");
    const name = isScalar(keyNode) ? String(keyNode.value).trim() : "";
    const value = pair.value;
    if (!name || !value || (isScalar(value) && String(value.value).trim() === "")) continue;
    if (!isMap(value)) {
      f.issues.warning(`"${label}" içinde "${name}" { simge, renk } biçiminde olmalı`, line);
      continue;
    }
    const style = readIconStyle(
      new MapFields(
        value as YAMLMap<Node, Node | null>,
        ICON_STYLE_FIELDS,
        f.yaml,
        f.issues,
        `${label}: ${name}`,
      ),
    );
    const key = name.toLocaleLowerCase("tr");
    if (seen.has(key)) {
      f.issues.warning(`"${label}" içinde "${name}" iki kez var`, line);
      continue;
    }
    seen.add(key);
    if (!isEmptyStyle(style)) out[name] = style;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Simge eşlemini yazılacak düğüme çevirir. Eski eşlem yerinde güncellenir: satır sırası,
 * yorumlar ve kategorinin bilinmeyen alt alanları korunur; seçimi kalkan kategori silinir (elle
 * yazılmış, uygulamanın tanımadığı değerler kalır), yenisi sona eklenir. Her kategori tek satır:
 * `Market: { simge: 🛒, renk: yesil }`.
 */
function categoryIconsNode(
  map: YAMLMap<Node, Node | null>,
  yaml: ParsedYaml,
  icons: Record<string, IconStyle>,
  lang: Lang,
): YAMLMap<Node, Node | null> {
  const f = new MapFields(map, CONFIG_FIELDS, yaml, new IssueList(CONFIG_FILE));
  const old = f.node("categoryIcons");
  const node =
    old && isMap(old) ? (old as YAMLMap<Node, Node | null>) : new YAMLMap<Node, Node | null>();
  const wanted = new Map(Object.entries(icons).filter(([, style]) => !isEmptyStyle(style)));
  node.items = node.items.filter((pair) => {
    const name = isScalar(pair.key) ? String(pair.key.value).trim() : "";
    const style = wanted.get(name);
    wanted.delete(name);
    if (style === undefined && !(pair.value && isMap(pair.value))) {
      // Elle yazılmış ama okunamayan değer kalır; boş satır (`Market:`) atılır.
      const value = pair.value;
      return !!name && !!value && !(isScalar(value) && String(value.value).trim() === "");
    }
    const inner = pair.value && isMap(pair.value) ? pair.value : flowMap();
    writeIconStyle(inner as YAMLMap<Node, Node | null>, ICON_STYLE_FIELDS, lang, style ?? {});
    pair.value = inner;
    return (inner as YAMLMap).items.length > 0;
  });
  for (const [name, style] of wanted) {
    const inner = flowMap();
    writeIconStyle(inner, ICON_STYLE_FIELDS, lang, style);
    node.add({ key: new Scalar(name), value: inner });
  }
  return node;
}

function flowMap(): YAMLMap<Node, Node | null> {
  const m = new YAMLMap<Node, Node | null>();
  m.flow = true;
  return m;
}

/**
 * Bütçe eşlemini yazılacak düğüme çevirir. Eski eşlem varsa yerinde güncellenir: satır sırası ve
 * yorumlar korunur, kaldırılan kategori silinir, yenisi sona eklenir.
 */
function budgetsNode(
  map: YAMLMap<Node, Node | null>,
  yaml: ParsedYaml,
  budgets: Record<string, Kurus>,
): YAMLMap<Node, Node | null> {
  const f = new MapFields(map, CONFIG_FIELDS, yaml, new IssueList(CONFIG_FILE));
  const old = f.node("budgets");
  const node =
    old && isMap(old) ? (old as YAMLMap<Node, Node | null>) : new YAMLMap<Node, Node | null>();
  const comment = takeBudgetsComment(map);
  if (comment !== undefined) {
    // Anahtarın satır sonu yorumu: `butceler: # ...` olarak yerinde kalır.
    const pair = budgetsPair(map)!;
    (pair.key as Scalar).comment = comment;
  }
  const wanted = new Map(Object.entries(budgets));
  node.items = node.items.filter((pair) => {
    const name = isScalar(pair.key) ? String(pair.key.value).trim() : "";
    const amount = wanted.get(name);
    if (amount === undefined) return false;
    const scalar = new Scalar(formatMoneyText(amount));
    scalar.type = Scalar.QUOTE_DOUBLE;
    const prev = pair.value;
    if (prev && "comment" in prev && prev.comment) scalar.comment = prev.comment;
    pair.value = scalar;
    wanted.delete(name);
    return true;
  });
  for (const [name, amount] of wanted) {
    const scalar = new Scalar(formatMoneyText(amount));
    scalar.type = Scalar.QUOTE_DOUBLE;
    node.add({ key: new Scalar(name), value: scalar });
  }
  return node;
}

function budgetsPair(map: YAMLMap<Node, Node | null>) {
  const words = CONFIG_FIELDS.budgets;
  return map.items.find((pair) => {
    if (!isScalar(pair.key)) return false;
    const word = normalizeWord(String(pair.key.value));
    return word === words.tr || word === words.en;
  });
}

/**
 * `butceler: # yorum` satırındaki yorumu bulup eski yerinden söker. YAML kütüphanesi bu yorumu
 * anahtara değil, alttaki eşlemin `commentBefore`'una bağlar ve yazarken alt satıra
 * (`  # yorum`) taşır; sınırlar boşken yorum boş değerin satır sonu yorumudur. Yalnız tek
 * satırlık yorum anahtar satırına taşınır; çok satırlı blok yorum yerinde bırakılır.
 */
function takeBudgetsComment(map: YAMLMap<Node, Node | null>): string | undefined {
  const pair = budgetsPair(map);
  if (!pair || !isScalar(pair.key)) return undefined;
  const key = pair.key as Scalar;
  const value = pair.value;
  let comment = key.comment ?? undefined;
  key.comment = undefined;
  if (value && isMap(value) && value.commentBefore && !value.commentBefore.includes("\n")) {
    comment ??= value.commentBefore;
    value.commentBefore = undefined;
  } else if (value && isScalar(value) && String(value.value).trim() === "" && value.comment) {
    comment ??= value.comment;
    value.comment = undefined;
  }
  return comment || undefined;
}

/** Ayarı yazar. `previous` verilirse yorumlar ve bilinmeyen alanlar korunur. */
export function encodeConfig(config: ScryeConfig, previous?: string): string {
  const issues = new IssueList(CONFIG_FILE);
  const yaml = parseYaml(previous ?? "", issues);
  const map = issues.hasErrors ? null : rootMap(yaml, issues);
  if (!map) throw new Error(`${CONFIG_FILE} bozuk olduğu için yeniden yazılmaz`);
  if (previous === undefined) {
    yaml.doc.commentBefore = " Scrye veri klasörü. Biçim: docs/veri-formati.md";
  }
  const lang = config.lang;
  const F = CONFIG_FIELDS;
  writeField(map, F.version, lang, { text: String(config.version) });
  writeField(map, F.lang, lang, { text: config.lang });
  writeField(map, F.nick, lang, config.nick ? { text: config.nick } : undefined);
  writeField(map, F.currency, lang, { text: config.currency });
  writeField(
    map,
    F.variableBudget,
    lang,
    config.variableBudget !== undefined
      ? { text: formatMoneyText(config.variableBudget), quoted: true }
      : undefined,
  );
  writeField(map, F.categories, lang, config.categories ? { list: config.categories } : undefined);
  if (config.budgets && Object.keys(config.budgets).length) {
    writeField(map, F.budgets, lang, { node: budgetsNode(map, yaml, config.budgets) });
  } else {
    // Hiç sınır kalmayınca yorumlu anahtar boş değerle kalır (`butceler: # ...`); yorumsuzsa silinir.
    const comment = takeBudgetsComment(map);
    let empty: YamlValue = undefined;
    if (comment !== undefined) {
      const scalar = new Scalar("");
      scalar.comment = comment;
      empty = { node: scalar };
    }
    writeField(map, F.budgets, lang, empty);
  }
  const icons = categoryIconsNode(map, yaml, config.categoryIcons ?? {}, lang);
  writeField(map, F.categoryIcons, lang, icons.items.length ? { node: icons } : undefined);
  writeField(
    map,
    F.buffer,
    lang,
    config.buffer !== undefined
      ? { text: formatMoneyText(config.buffer), quoted: true }
      : undefined,
  );
  writeField(
    map,
    F.customIcons,
    lang,
    config.customIcons && Object.keys(config.customIcons).length
      ? { node: customIconsNode(config.customIcons) }
      : undefined,
  );
  writeField(
    map,
    F.rangeCalendars,
    lang,
    config.rangeCalendars?.length
      ? { node: rangeCalendarsNode(config.rangeCalendars, lang) }
      : undefined,
  );
  writeField(
    map,
    F.quickTemplates,
    lang,
    config.quickTemplates?.length
      ? { node: quickTemplatesNode(config.quickTemplates, lang) }
      : undefined,
  );
  writeField(
    map,
    F.importRules,
    lang,
    config.importRules?.length ? { node: importRulesNode(config.importRules, lang) } : undefined,
  );
  return stringifyYaml(yaml.doc);
}
