/**
 * Item styles use `simge:` and `renk:`. Category styles live under `kategori_simgeleri:`.
 * Icons are single emojis or preset names. Names are read in either language and written
 * in the folder language. Colors come from the chart palette.
 *
 * Unknown styles produce warnings, fall back to automatic styling, and survive rewrites.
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

/** Allows long emoji sequences while bounding input length. */
const MAX_EMOJI_LENGTH = 32;
const PICTO = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;

/** Checks whether the text is a single emoji grapheme. */
export function isEmoji(text: string): boolean {
  if (!text || text.length > MAX_EMOJI_LENGTH || !PICTO.test(text)) return false;
  const segments = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text);
  return [...segments].length === 1;
}

export function isIconName(text: string): text is IconName {
  return Object.hasOwn(ICON_VALUES, text);
}

/** Returns the canonical icon name or emoji, or null if unrecognized. */
export function parseIcon(text: string): string | null {
  const t = text.trim();
  if (isEmoji(t)) return t;
  // Custom icon references such as "@elektrik" resolve to SVG in `ozel_simgeler:`.
  if (t.startsWith("@") && CUSTOM_ICON_ID.test(t.slice(1))) return t;
  return lookupValue(ICON_VALUES, t);
}

/** Maps a canonical icon to its spelling in the folder language. */
export function iconText(icon: string, lang: Lang): string {
  return isIconName(icon) ? ICON_VALUES[icon][lang] : icon;
}

export function parseColor(text: string): IconColor | null {
  return lookupValue(COLOR_VALUES, text);
}

type StyleKey = "icon" | "color";

/** Reads both style fields and warns about unknown values without discarding the record. */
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

/** Writes or clears both fields, preserving unknown values when no replacement is supplied. */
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

/** Whether both icon and color use automatic styling. */
export function isEmptyStyle(style: IconStyle | undefined): boolean {
  return !style || (style.icon === undefined && style.color === undefined);
}
