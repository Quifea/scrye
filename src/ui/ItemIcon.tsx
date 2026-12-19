/**
 * Item icons use the group's theme chart color, with a tinted background. Income uses the positive
 * color. An item or category override takes precedence through `resolveIcon`.
 */
import {
  ArrowDownLeft,
  CalendarClock,
  CreditCard,
  House,
  Receipt,
  Repeat,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { IconStyle, ScryeData } from "@/storage";
import { cn } from "@/lib/utils";
import { Glyph } from "./Glyph";
import { colorVar } from "./iconStyle";
import { groupOf, type Group } from "./ledger";

/** Icon types outside item groups are card statements and standalone transactions. */
export type IconKind = Group | "statement" | "tx";

const ICONS: Record<IconKind, { icon: LucideIcon; color: string }> = {
  income: { icon: ArrowDownLeft, color: "var(--yosun)" },
  bill: { icon: Zap, color: "var(--chart-4)" },
  regular: { icon: House, color: "var(--chart-1)" },
  subscription: { icon: Repeat, color: "var(--chart-7)" },
  installment: { icon: CreditCard, color: "var(--chart-5)" },
  once: { icon: CalendarClock, color: "var(--chart-3)" },
  statement: { icon: CreditCard, color: "var(--chart-2)" },
  tx: { icon: Receipt, color: "var(--soluk)" },
};

/** Fallback icon and CSS color for the type. */
export function autoAppearance(kind: IconKind): { icon: LucideIcon; color: string } {
  return ICONS[kind];
}

/** Use the linked item's group to choose an icon when available. */
export function iconKindOf(
  data: ScryeData,
  ref: { itemId?: string; kind: "income" | "expense"; card?: unknown },
): IconKind {
  if (ref.card) return "statement";
  const item = ref.itemId ? data.items.find((i) => i.id === ref.itemId) : undefined;
  if (item) return groupOf(item);
  return ref.kind === "income" ? "income" : "tx";
}

export function ItemIcon({
  kind,
  style,
  size = "md",
  className,
}: {
  kind: IconKind;
  /** User selection, falling back to the type's icon and color. */
  style?: IconStyle;
  size?: "sm" | "md";
  className?: string;
}) {
  const auto = ICONS[kind];
  const color = style?.color ? colorVar(style.color) : auto.color;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center",
        size === "md" ? "size-9 rounded-[10px]" : "size-7 rounded-lg",
        className,
      )}
      style={{ color, background: `color-mix(in srgb, ${color} 15%, transparent)` }}
    >
      <Glyph
        icon={style?.icon}
        fallback={auto.icon}
        size={size === "md" ? 17 : 14}
        strokeWidth={2.2}
      />
    </span>
  );
}
