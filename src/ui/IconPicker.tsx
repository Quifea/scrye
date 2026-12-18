/**
 * Simge ve renk seçici (Base UI Popover): düğme o anki simgeyi gösterir; açılan pencerede elle
 * seçilmiş emoji listesi, başka bir emoji için metin kutusu (tek grafem), hazır ikon ızgarası ve
 * grafik paletinden renk noktaları. "Otomatik" seçimi kaldırır: kalemde kategorinin, kategoride
 * addan tahmin edilen simgeye düşülür. Harici emoji kütüphanesi yok.
 *
 * Seçim her tıklamada `onChange` ile bildirilir; pencere açık kalır (simge ve renk birlikte
 * seçilebilsin). Kaydetmeyi çağıran yapar (kalem penceresi formla, Ayarlar kapanınca).
 */
import { useState, type KeyboardEvent } from "react";
import { Popover } from "@base-ui/react/popover";
import type { LucideIcon } from "lucide-react";
import { Ban } from "lucide-react";
import {
  ICON_COLORS,
  ICON_NAMES,
  isEmoji,
  type IconStyle,
  type ScryeConfig,
  type ScryeData,
} from "@/storage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/react";
import { categoryIcon } from "./categoryIcon";
import { Glyph, GLYPHS } from "./Glyph";
import { categoryStyle, colorVar, EMOJIS, withCategoryStyle } from "./iconStyle";
import { chartColor } from "./ledgerUi";
import { AiIconGroup, CustomIconGrid } from "./AiIcons";
import { customIconId, customIconIds } from "./customIcons";

const CELL =
  "grid size-7 cursor-pointer place-items-center rounded-md transition-colors hover:bg-yuzey-2 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none aria-pressed:bg-pirinc/15 aria-pressed:ring-2 aria-pressed:ring-pirinc";

export interface IconPickerProps {
  value: IconStyle;
  onChange: (next: IconStyle) => void;
  /** Seçim yokken devralınan (kalemde kategorinin seçimi). */
  inherited?: IconStyle;
  /** Hiç seçim yokken çizilen simge ve CSS rengi. */
  autoIcon: LucideIcon;
  autoColor: string;
  /** Düğmenin ekran okuyucu adı. */
  label: string;
  /** Pencerenin üstündeki kısa açıklama (otomatik ne demek). */
  hint: string;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  /** Verilirse "Yapay zekâyla çiz" kısmı görünür: SVG'yi kaydedip simge adını döner. */
  onAiIcon?: (prompt: string, svg: string) => Promise<string | null>;
  /** Düğmedeki simgenin boyu (px); düğmenin boyu `className` ile. */
  glyphSize?: number;
  className?: string;
  "data-testid"?: string;
}

export function IconPicker({
  value,
  onChange,
  inherited,
  autoIcon,
  autoColor,
  label,
  hint,
  onOpenChange,
  disabled,
  onAiIcon,
  glyphSize = 17,
  className,
  "data-testid": testId,
}: IconPickerProps) {
  const t = useT();
  const s = t.simge;
  const [custom, setCustom] = useState("");
  const [error, setError] = useState(false);
  const icon = value.icon ?? inherited?.icon;
  const colorName = value.color ?? inherited?.color;
  const color = colorName ? colorVar(colorName) : autoColor;
  const set = (patch: IconStyle) => {
    const next = { ...value, ...patch };
    if (next.icon === undefined) delete next.icon;
    if (next.color === undefined) delete next.color;
    onChange(next);
  };
  const applyCustom = () => {
    const text = custom.trim();
    if (!isEmoji(text)) return setError(true);
    setError(false);
    setCustom("");
    set({ icon: text });
  };
  const onCustomKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    applyCustom();
  };
  const empty = value.icon === undefined && value.color === undefined;

  return (
    <Popover.Root
      onOpenChange={(open) => {
        if (!open) {
          setCustom("");
          setError(false);
        }
        onOpenChange?.(open);
      }}
    >
      <Popover.Trigger
        type="button"
        disabled={disabled}
        aria-label={s.change(label)}
        title={s.title}
        data-testid={testId}
        className={cn(
          "grid size-9 shrink-0 cursor-pointer place-items-center rounded-[10px] transition-shadow outline-none",
          "hover:ring-foreground/25 focus-visible:ring-ring/60 hover:ring-2 focus-visible:ring-3 data-popup-open:ring-2 data-popup-open:ring-[var(--pirinc)]",
          "disabled:pointer-events-none disabled:opacity-50",
          className,
        )}
        style={{ color, background: `color-mix(in srgb, ${color} 15%, transparent)` }}
      >
        <Glyph icon={icon} fallback={autoIcon} size={glyphSize} strokeWidth={2.2} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={6} className="isolate z-50">
          <Popover.Popup
            aria-label={s.title}
            className={cn(
              "bg-popover text-popover-foreground ring-foreground/10 w-[340px] origin-(--transform-origin) rounded-xl p-3 shadow-md ring-1 outline-none",
              // Yalnız solma: büyüme (zoom) bu büyük, emoji dolu kutuyu her ölçek adımında yeniden
              // çizdiriyordu; Lilith'in makinesinde açılış/kapanış başına ~200 ms çizim, 70-90 ms'lik
              // kareler ("kasıyor", 12-18 ölçümü). Solmada çizim ~1 ms.
              "data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 duration-100",
            )}
            data-testid={testId ? `${testId}-popup` : undefined}
          >
            <div className="mb-1 flex items-center justify-between gap-2">
              <Popover.Title className="m-0 text-sm font-bold">{s.title}</Popover.Title>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={empty}
                onClick={() => onChange({})}
                data-testid="icon-auto"
              >
                {s.autoAll}
              </Button>
            </div>
            <p className="text-soluk mt-0 mb-3 text-xs leading-snug">{hint}</p>

            <Group title={s.emoji}>
              <div className="grid grid-cols-10 gap-0.5" data-testid="icon-emojis">
                {EMOJIS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    aria-label={e}
                    aria-pressed={value.icon === e}
                    onClick={() => set({ icon: e })}
                    className={cn(CELL, "text-[17px] leading-none")}
                  >
                    {e}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <Input
                  value={custom}
                  onChange={(e) => {
                    setCustom(e.target.value);
                    setError(false);
                  }}
                  onKeyDown={onCustomKey}
                  placeholder={s.customPlaceholder}
                  aria-label={s.custom}
                  aria-invalid={error || undefined}
                  className="h-8 flex-1 text-sm"
                  data-testid="icon-custom"
                />
                <Button type="button" variant="outline" size="sm" onClick={applyCustom}>
                  {s.customApply}
                </Button>
              </div>
              {error && (
                <p className="text-muhur-acik mt-1 mb-0 text-xs" role="alert">
                  {s.customInvalid}
                </p>
              )}
            </Group>

            <Group title={s.icons}>
              <div className="grid grid-cols-10 gap-0.5" data-testid="icon-names">
                <button
                  type="button"
                  aria-label={s.auto}
                  title={s.auto}
                  aria-pressed={value.icon === undefined}
                  onClick={() => set({ icon: undefined })}
                  className={cn(CELL, "text-soluk border border-dashed")}
                >
                  <Glyph icon={inherited?.icon} fallback={autoIcon} size={16} />
                </button>
                {ICON_NAMES.map((name) => {
                  const Icon = GLYPHS[name];
                  return (
                    <button
                      key={name}
                      type="button"
                      aria-label={s.names[name]}
                      title={s.names[name]}
                      aria-pressed={value.icon === name}
                      onClick={() => set({ icon: name })}
                      className={CELL}
                    >
                      <Icon className="size-4" strokeWidth={2} />
                    </button>
                  );
                })}
              </div>
            </Group>

            {(onAiIcon || customIconIds().length > 0) && (
              <Group title={t.ai.group}>
                <CustomIconGrid
                  ids={customIconIds()}
                  value={value.icon}
                  onPick={(icon) => set({ icon })}
                  cell={CELL}
                />
                {onAiIcon && (
                  <AiIconGroup
                    disabled={disabled}
                    onUse={async (prompt, svg) => {
                      const id = await onAiIcon(prompt, svg);
                      if (id) set({ icon: `@${id}` });
                      return id;
                    }}
                  />
                )}
              </Group>
            )}

            <Group title={s.color} last>
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label={s.color}
                data-testid="icon-colors"
              >
                <button
                  type="button"
                  aria-label={s.autoColor}
                  title={s.autoColor}
                  aria-pressed={value.color === undefined}
                  onClick={() => set({ color: undefined })}
                  className={cn(DOT, "text-soluk grid place-items-center border border-dashed")}
                >
                  <Ban className="size-3.5" aria-hidden />
                </button>
                {ICON_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={s.colors[c]}
                    title={s.colors[c]}
                    aria-pressed={value.color === c}
                    onClick={() => set({ color: c })}
                    className={DOT}
                    style={{ background: colorVar(c) }}
                  />
                ))}
              </div>
            </Group>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

const DOT =
  "size-6 cursor-pointer rounded-full transition-shadow ring-offset-2 ring-offset-popover hover:ring-2 hover:ring-foreground/25 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none aria-pressed:ring-2 aria-pressed:ring-foreground";

function Group({
  title,
  last,
  children,
}: {
  title: string;
  last?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={cn(!last && "mb-3 border-b pb-3")}>
      <h3 className="text-soluk m-0 mb-1.5 text-[11px] font-semibold tracking-wide uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

/**
 * Ayarlar > Kategoriler satırındaki seçici. Seçim pencere kapanınca tek seferde `scrye.yaml`
 * `kategori_simgeleri`ne yazılır (her tıklamada dosya yazılmasın diye).
 */
export function CategoryIconButton({
  data,
  category,
  color,
  save,
}: {
  data: ScryeData;
  category: string;
  /** Otomatik grafik rengi (`categoryColors`). */
  color: number;
  save: (c: ScryeConfig, done: string) => Promise<boolean>;
}) {
  const t = useT();
  const saved = categoryStyle(data, category) ?? {};
  const [draft, setDraft] = useState<IconStyle | null>(null);
  const value = draft ?? saved;
  return (
    <IconPicker
      value={value}
      onChange={setDraft}
      autoIcon={categoryIcon(category)}
      autoColor={chartColor(color)}
      label={category}
      hint={t.simge.autoCategory}
      disabled={data.readOnly}
      onAiIcon={async (prompt, svg) => {
        const icons = data.config.customIcons ?? {};
        const id = customIconId(prompt, new Set(Object.keys(icons)));
        const ok = await save(
          { ...data.config, customIcons: { ...icons, [id]: svg } },
          t.ai.added(id),
        );
        return ok ? id : null;
      }}
      className="size-7 rounded-lg"
      glyphSize={14}
      onOpenChange={(open) => {
        if (open || draft === null) return;
        setDraft(null);
        if (sameStyle(draft, saved)) return;
        void save(
          { ...data.config, categoryIcons: withCategoryStyle(data.config, category, draft) },
          t.simge.saved(category),
        );
      }}
      data-testid="category-icon"
    />
  );
}

function sameStyle(a: IconStyle, b: IconStyle): boolean {
  return a.icon === b.icon && a.color === b.color;
}
