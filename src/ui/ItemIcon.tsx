/**
 * Kalem simgesi: satırın solundaki yuvarlak köşeli kare (Takvim, gün paneli, Düzenli). Renk
 * kalemin grubundan gelir ve temanın grafik renklerini (`--chart-*`) kullanır; zemin aynı rengin
 * hafif tonu, simge rengin kendisi. Gelir artı rengindedir. Kullanıcı kalem ya da kategori için
 * simge/renk seçtiyse (`style`, bkz. iconStyle.ts `resolveIcon`) o kazanır.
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

/** Grup dışı iki tür: kart ekstresi ve kayıtlı (kaleme bağlı olmayan) işlem. */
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

/** Türün otomatik simgesi ve CSS rengi (seçim yokken). */
export function autoAppearance(kind: IconKind): { icon: LucideIcon; color: string } {
  return ICONS[kind];
}

/** Olayın ya da işlemin simge türü: kaleme bağlıysa kalemin grubu. */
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
  /** Kullanıcının seçimi; yoksa türün simgesi ve rengi. */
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
