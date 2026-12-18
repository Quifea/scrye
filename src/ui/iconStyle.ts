/**
 * Kullanıcının seçtiği simge ve rengin çözümü. Sıra: kalemin kendi seçimi → kategorinin seçimi
 * (`scrye.yaml` `kategori_simgeleri`) → otomatik (çağıranın bugünkü simgesi: kalem grubu ya da
 * kategori adından `categoryIcon`). Simge ve renk ayrı ayrı düşer: kalem yalnız rengi seçtiyse
 * simge kategoriden gelir. Tek seferlik işlem kendi simgesini tutmaz; kalemine, yoksa
 * kategorisine bakar. React bilmez; testleri iconStyle.test.ts.
 */
import type { IconColor, IconStyle, RuleItem, ScryeConfig, ScryeData } from "@/storage";
import { ICON_COLORS } from "@/storage";

/** Çözülecek kayıt: kalem, işlem ya da olay (kalem kimliği ve/veya kategori). */
export type IconRef = RuleItem | { itemId?: string; category?: string };

const lower = (s: string) => s.toLocaleLowerCase("tr");

/** Elle seçilmiş emoji listesi: para, ev, ulaşım, yeme-içme, sağlık, eğlence, aile. */
// prettier-ignore
export const EMOJIS = [
  "🛒", "🏠", "🔑", "💡", "💧", "🔥", "📶", "📱", "🚌", "🚗",
  "⛽", "✈️", "💼", "💰", "💵", "💳", "🏦", "🐷", "📈", "🧾",
  "🍽️", "☕", "🍕", "🥦", "💊", "🏥", "🏋️", "🎓", "📚", "🎬",
  "🎧", "🎮", "👕", "🎁", "❤️", "🐾", "👶", "🔧", "🎉", "🌱",
] as const;

/** Kategorinin seçimi (ad büyük/küçük harf duyarsız); yoksa undefined. */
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

/** Renk adının grafik sırası (0…7, `--chart-(n+1)`); gri nötrdür (-1). */
export function colorIndex(color: IconColor): number {
  return color === "gray" ? -1 : ICON_COLORS.indexOf(color);
}

/** Simgede kullanılacak CSS rengi; gri ikincil metin rengidir (dört temada okunur). */
export function colorVar(color: IconColor): string {
  const i = colorIndex(color);
  return i < 0 ? "var(--soluk)" : `var(--chart-${i + 1})`;
}

/**
 * Kategorilere seçilmiş renkler, `categoryColors` için: küçük harfli ad → grafik sırası. Ay
 * özetinin halkası ve Defter'in rozetleri böylece seçilen rengi kullanır.
 */
export function chosenColors(data: ScryeData): Map<string, number> {
  const out = new Map<string, number>();
  for (const [name, style] of Object.entries(data.config.categoryIcons ?? {})) {
    if (style.color && !out.has(lower(name))) out.set(lower(name), colorIndex(style.color));
  }
  return out;
}

/**
 * Kategori seçimini değiştirilmiş eşlem; boş seçim kategoriyi eşlemden çıkarır. Ad dosyada
 * başka harf büyüklüğüyle yazılmışsa o anahtar güncellenir (iki kayıt açılmaz). Hiç seçim
 * kalmazsa undefined.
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
