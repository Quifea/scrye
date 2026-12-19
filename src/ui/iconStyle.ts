/**
 * Resolves icon and color independently from the item, category, or caller's automatic
 * default. Transactions inherit styles from the linked item or category.
 */
import type { IconColor, IconStyle, RuleItem, ScryeConfig, ScryeData } from "@/storage";
import { ICON_COLORS } from "@/storage";

/** Item, transaction, or event with an item ID or category to look up. */
export type IconRef = RuleItem | { itemId?: string; category?: string };

const lower = (s: string) => s.toLocaleLowerCase("tr");

/** Curated emoji covering money, home, transit, food, health, entertainment, and family. */
// prettier-ignore
export const EMOJIS = [
  "🛒", "🏠", "🔑", "💡", "💧", "🔥", "📶", "📱", "🚌", "🚗",
  "⛽", "✈️", "💼", "💰", "💵", "💳", "🏦", "🐷", "📈", "🧾",
  "🍽️", "☕", "🍕", "🥦", "💊", "🏥", "🏋️", "🎓", "📚", "🎬",
  "🎧", "🎮", "👕", "🎁", "❤️", "🐾", "👶", "🔧", "🎉", "🌱",
] as const;

/** Case-insensitive category selection, or undefined when absent. */
export function categoryStyle(
  data: ScryeData,
  category: string | undefined,
): IconStyle | undefined {
  const icons = data.config.categoryIcons;
  if (!icons || !category) return undefined;
  if (icons[category]) return icons[category];
  const key = lower(category);
  const name = Object.keys(icons).find((k) => lower(k) === key);
  return name === undefined ? undefined : icons[name];
}

export function resolveIcon(ref: IconRef, data: ScryeData): IconStyle {
  const item =
    "rule" in ref ? ref : ref.itemId ? data.items.find((i) => i.id === ref.itemId) : undefined;
  const category = ("rule" in ref ? undefined : ref.category) ?? item?.category;
  const cat = categoryStyle(data, category);
  const out: IconStyle = {};
  const icon = item?.icon ?? cat?.icon;
  const color = item?.color ?? cat?.color;
  if (icon !== undefined) out.icon = icon;
  if (color !== undefined) out.color = color;
  return out;
}

/** Chart color index from 0 to 7. Gray is neutral and uses -1. */
export function colorIndex(color: IconColor): number {
  return color === "gray" ? -1 : ICON_COLORS.indexOf(color);
}

/** CSS color for the icon. Gray uses the secondary text color. */
export function colorVar(color: IconColor): string {
  const i = colorIndex(color);
  return i < 0 ? "var(--soluk)" : `var(--chart-${i + 1})`;
}

/** Maps lowercased category names to selected chart colors for the month summary and Ledger. */
export function chosenColors(data: ScryeData): Map<string, number> {
  const out = new Map<string, number>();
  for (const [name, style] of Object.entries(data.config.categoryIcons ?? {})) {
    if (style.color && !out.has(lower(name))) out.set(lower(name), colorIndex(style.color));
  }
  return out;
}

/**
 * Updates a category's style under its existing case-insensitive key. Empty selections
 * remove the entry. Returns undefined if no selections remain.
 */
export function withCategoryStyle(
  config: ScryeConfig,
  category: string,
  style: IconStyle | undefined,
): Record<string, IconStyle> | undefined {
  const key = lower(category);
  const out: Record<string, IconStyle> = {};
  let name = category;
  for (const [k, v] of Object.entries(config.categoryIcons ?? {})) {
    if (lower(k) === key) name = k;
    else out[k] = v;
  }
  const next: IconStyle = {};
  if (style?.icon !== undefined) next.icon = style.icon;
  if (style?.color !== undefined) next.color = style.color;
  if (next.icon !== undefined || next.color !== undefined) out[name] = next;
  return Object.keys(out).length ? out : undefined;
}
