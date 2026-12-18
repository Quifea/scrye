/**
 * Defter'in ortak görünüm parçaları (Faz 10): kart, kart başlığı, yuvarlak bölmeli seçici,
 * kategori simgesi rozeti, ödeme yolu çipi. Yalnız tema değişkenleriyle çizilir; dört temada da
 * aynı düzen.
 */
import type { ReactNode } from "react";
import type { Account, IconStyle } from "@/storage";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/react";
import { categoryIcon } from "./categoryIcon";
import { Glyph } from "./Glyph";
import { colorVar } from "./iconStyle";
import { methodOfType } from "./payMethod";

export const CARD = "bg-card rounded-xl border p-5 shadow-(--golge)";

export function Card({
  className,
  children,
  ...rest
}: {
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
  "data-testid"?: string;
}) {
  return (
    <section className={cn(CARD, className)} {...rest}>
      {children}
    </section>
  );
}

export function CardHead({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn("mb-3 flex min-h-9 flex-wrap items-center justify-between gap-2", className)}
    >
      {children}
    </div>
  );
}

export function CardTitle({ children }: { children: ReactNode }) {
  return <h2 className="m-0 text-base font-bold tracking-tight">{children}</h2>;
}

export interface SegOption<T extends string> {
  value: T;
  label: ReactNode;
  testId?: string;
  title?: string;
  /** Seçiliyken özel renk (ör. gider için kırmızı ton). */
  onClass?: string;
}

/**
 * Yuvarlak bölmeli seçici (Base UI ToggleGroup): seçili bölme kart içi yüzeyde, ince çizgili.
 * `full` tüm genişliği eşit bölmelerle doldurur. `value` boşsa hiçbir bölme seçili değildir
 * (ör. hesabı silinmiş kaydın ödeme yolu).
 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  full,
  size = "md",
  className,
  id,
  "data-testid": testId,
}: {
  value: T | undefined;
  onChange: (v: T) => void;
  options: readonly SegOption<T>[];
  label: string;
  full?: boolean;
  size?: "sm" | "md";
  className?: string;
  id?: string;
  "data-testid"?: string;
}) {
  return (
    <ToggleGroup
      id={id}
      value={value === undefined ? [] : [value]}
      onValueChange={(v: string[]) => v[0] && onChange(v[0] as T)}
      aria-label={label}
      spacing={0}
      className={cn(
        "bg-card gap-0.5 rounded-full border p-[3px]",
        full && "flex w-full",
        className,
      )}
      data-testid={testId}
    >
      {options.map((o) => (
        <ToggleGroupItem
          key={o.value}
          value={o.value}
          title={o.title}
          data-testid={o.testId}
          className={cn(
            "text-soluk hover:text-foreground h-auto min-w-0 cursor-pointer rounded-full border-0 font-semibold transition-colors hover:bg-transparent",
            "group-data-[spacing=0]/toggle-group:rounded-full group-data-horizontal/toggle-group:data-[spacing=0]:first:rounded-full group-data-horizontal/toggle-group:data-[spacing=0]:last:rounded-full",
            size === "sm" ? "px-3 py-1 text-xs" : "px-3.5 py-1.5 text-[13px]",
            full && "flex-1 py-2",
            "aria-pressed:bg-yuzey-2 aria-pressed:text-foreground aria-pressed:shadow-[inset_0_0_0_1px_var(--cizgi)]",
            "data-[pressed]:bg-yuzey-2 data-[pressed]:text-foreground",
            o.onClass,
          )}
        >
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Kategori renginin CSS değeri: grafik rengi (0…7) ya da nötr (-1). */
export function chartColor(index: number): string {
  return index < 0 ? "var(--chart-other)" : `var(--chart-${(index % 8) + 1})`;
}

/**
 * Yuvarlatılmış kare kategori simgesi; zemin kategorinin grafik renginin hafif tonu. Kullanıcı
 * simge/renk seçtiyse (`style`, bkz. iconStyle.ts `resolveIcon`) o kazanır.
 */
export function CategoryBadge({
  category,
  color,
  style,
  muted,
  size = "md",
}: {
  category: string;
  color: number;
  style?: IconStyle;
  muted?: boolean;
  size?: "sm" | "md";
}) {
  const c = style?.color ? colorVar(style.color) : chartColor(color);
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center",
        size === "md" ? "size-[38px] rounded-xl" : "size-8 rounded-[10px]",
        muted && "opacity-55",
      )}
      style={{ background: `color-mix(in srgb, ${c} 17%, transparent)`, color: c }}
    >
      <Glyph icon={style?.icon} fallback={categoryIcon(category)} size={size === "md" ? 18 : 16} />
    </span>
  );
}

/** Hesabın türüne göre ödeme yolu çipi (Nakit / Kart / Kredi); hesap yoksa hiçbir şey. */
export function PayChip({
  accounts,
  accountId,
}: {
  accounts: readonly Account[];
  accountId: string | undefined;
}) {
  const t = useT();
  const account = accountId ? accounts.find((a) => a.id === accountId) : undefined;
  if (!account) return <span />;
  const method = methodOfType(account.type);
  return (
    <span
      className="text-soluk rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold whitespace-nowrap"
      title={account.name}
    >
      {t.giris.methods[method]}
    </span>
  );
}
