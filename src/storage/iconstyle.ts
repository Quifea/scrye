/**
 * Simge ve renk alanları: kalemde `simge:`/`renk:`, `scrye.yaml` içinde `kategori_simgeleri:`.
 * Simge ya tek bir emoji (dosyada olduğu gibi) ya da hazır ikon listesinden bir addır (klasörün
 * dilinde yazılır, iki dilde okunur). Renk grafik paletinden addır; serbest renk yok.
 *
 * Bunlar yalnız görünüştür: tanınmayan değer kaydı bozmaz, uyarıyla otomatik simgeye düşer ve
 * dosya yeniden yazılırken yerinde bırakılır (kullanıcının elle yazdığı silinmez).
 */
import { CUSTOM_ICON_ID, type IconColor, type IconName, type IconStyle } from "./schema";
import {
  COLOR_VALUES,
  ICON_VALUES,
  lookupValue,
  normalizeWord,
  type FieldSet,
  type Lang,
} from "./vocabulary";
import { isScalar, writeField, type MapFields, type Node, type YAMLMap } from "./yamlfields";

export const ICON_NAMES = Object.keys(ICON_VALUES) as IconName[];
export const ICON_COLORS = Object.keys(COLOR_VALUES) as IconColor[];

/** Uzun ZWJ dizileri (aile, bayrak) için cömert ama sınırlı. */
const MAX_EMOJI_LENGTH = 32;
const PICTO = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;

/** Metin tek bir grafem ve emoji mi ("🛒", "👩‍💻", "🇹🇷"; "a", "🛒🛒", "ab" değil). */
export function isEmoji(text: string): boolean {
  if (!text || text.length > MAX_EMOJI_LENGTH || !PICTO.test(text)) return false;
  const segments = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text);
  return [...segments].length === 1;
}

export function isIconName(text: string): text is IconName {
  return Object.hasOwn(ICON_VALUES, text);
}

/** Dosyadaki simge metni → kanonik değer (emoji ya da ikon adı); tanınmazsa null. */
export function parseIcon(text: string): string | null {
  const t = text.trim();
  if (isEmoji(t)) return t;
  // Özel (yapay zekâyla çizilmiş) simge: "@elektrik"; SVG'si scrye.yaml `ozel_simgeler:` içinde.
  if (t.startsWith("@") && CUSTOM_ICON_ID.test(t.slice(1))) return t;
  return lookupValue(ICON_VALUES, t);
}

/** Kanonik simge → dosyadaki yazım. */
export function iconText(icon: string, lang: Lang): string {
  return isIconName(icon) ? ICON_VALUES[icon][lang] : icon;
}

export function parseColor(text: string): IconColor | null {
  return lookupValue(COLOR_VALUES, text);
}

type StyleKey = "icon" | "color";

/** İki alanı okur; tanınmayan değer uyarıdır, kayıt kullanılmaya devam eder. */
export function readIconStyle<K extends string>(f: MapFields<K | StyleKey>): IconStyle {
  const style: IconStyle = {};
  const prefix = f.context ? `${f.context}: ` : "";
  const iconText = f.text("icon");
  if (iconText) {
    const icon = parseIcon(iconText);
    if (icon !== null) style.icon = icon;
    else
      f.issues.warning(
        `${prefix}"${f.key("icon")}" tanınmadı: "${iconText}" (tek bir emoji ya da hazır simge adı, ör. market); otomatik simge kullanılıyor`,
        f.line("icon"),
      );
  }
  const colorText = f.text("color");
  if (colorText) {
    const color = parseColor(colorText);
    if (color !== null) style.color = color;
    else
      f.issues.warning(
        `${prefix}"${f.key("color")}" tanınmadı: "${colorText}" (seçenekler: ${ICON_COLORS.map(
          (c) => COLOR_VALUES[c].tr,
        ).join(", ")}); otomatik renk kullanılıyor`,
        f.line("color"),
      );
  }
  return style;
}

/**
 * İki alanı yazar ya da siler. Değer yoksa ve dosyada tanınmayan (uygulamanın okuyamadığı) bir
 * değer duruyorsa o satıra dokunulmaz.
 */
export function writeIconStyle(
  map: YAMLMap<Node, Node | null>,
  fields: FieldSet<StyleKey>,
  lang: Lang,
  style: IconStyle,
): void {
  const keep = (field: StyleKey, valid: (text: string) => boolean) => {
    const { tr, en } = fields[field];
    const pair = map.items.find((p) => {
      const word = isScalar(p.key) ? normalizeWord(String(p.key.value)) : "";
      return word === tr || word === en;
    });
    const value = pair?.value;
    if (!value || !isScalar(value)) return false;
    const text = String(value.value).trim();
    return text !== "" && !valid(text);
  };
  if (style.icon !== undefined || !keep("icon", (t) => parseIcon(t) !== null)) {
    writeField(
      map,
      fields.icon,
      lang,
      style.icon !== undefined ? { text: iconText(style.icon, lang) } : undefined,
    );
  }
  if (style.color !== undefined || !keep("color", (t) => parseColor(t) !== null)) {
    writeField(
      map,
      fields.color,
      lang,
      style.color !== undefined ? { text: COLOR_VALUES[style.color][lang] } : undefined,
    );
  }
}

/** Boş stil (ikisi de otomatik) mi. */
export function isEmptyStyle(style: IconStyle | undefined): boolean {
  return !style || (style.icon === undefined && style.color === undefined);
}
