/**
 * Tema seçici: üst çubukta palet düğmesi (açılır üç örnek) ve Ayarlar > Görünüm'de üç kart.
 * Seçim, tıklanan örneğin ortasından açılan daireyle uygulanır (bkz. theme.ts).
 */
import { Popover } from "@base-ui/react/popover";
import { Check, Palette } from "lucide-react";
import { useState, type MouseEvent } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/react";
import { originOf, setTheme, SWATCHES, THEMES, useTheme, type Theme } from "./theme";

/** Küçük tema örneği: zemin, üstünde kart, kartta vurgu çizgisi. */
function Swatch({ theme, className }: { theme: Theme; className?: string }) {
  const c = SWATCHES[theme];
  return (
    <span
      aria-hidden
      className={cn("relative block overflow-hidden rounded-[10px] border", className)}
      style={{ background: c.bg, borderColor: "color-mix(in srgb, currentColor 18%, transparent)" }}
    >
      <span
        className="absolute inset-x-[14%] top-[22%] bottom-[22%] rounded-[6px]"
        style={{ background: c.surface }}
      />
      <span
        className="absolute top-[38%] left-[24%] h-[14%] w-[34%] rounded-full"
        style={{ background: c.accent }}
      />
      <span
        className="absolute top-[60%] left-[24%] h-[8%] w-[52%] rounded-full opacity-40"
        style={{ background: c.accent }}
      />
    </span>
  );
}

const pick = (theme: Theme) => (e: MouseEvent<HTMLElement>) =>
  setTheme(theme, originOf(e.currentTarget));

/** Kenar çubuğu: palet düğmesi ve açılır üç tema. */
export function ThemeButton({
  side = "bottom",
  align = "end",
}: {
  side?: "bottom" | "top" | "right";
  align?: "start" | "center" | "end";
} = {}) {
  const t = useT();
  const current = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={t.tema.choose}
        title={t.tema.choose}
        data-testid="theme-button"
        className="border-border bg-card text-soluk hover:text-foreground data-popup-open:text-foreground grid size-9 cursor-pointer place-items-center rounded-full border transition-colors"
      >
        <Palette aria-hidden className="size-4" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side={side} align={align} sideOffset={8} className="isolate z-50">
          <Popover.Popup
            aria-label={t.tema.choose}
            className={cn(
              "bg-popover text-popover-foreground ring-foreground/10 origin-(--transform-origin) rounded-2xl p-2 shadow-lg ring-1 outline-none",
              "data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 duration-150",
            )}
            data-testid="theme-popup"
          >
            <Popover.Title className="text-soluk px-2 pt-1 pb-2 text-xs font-semibold">
              {t.tema.title}
            </Popover.Title>
            <ul className="m-0 flex list-none gap-1.5 p-0">
              {THEMES.map((th) => (
                <li key={th}>
                  <button
                    type="button"
                    aria-pressed={current === th}
                    onClick={(e) => {
                      pick(th)(e);
                      setOpen(false);
                    }}
                    data-testid={`theme-${th}`}
                    className={cn(
                      "hover:bg-accent flex w-[92px] cursor-pointer flex-col items-center gap-1.5 rounded-xl p-2 text-xs font-semibold transition-colors",
                      current === th ? "text-foreground" : "text-soluk",
                    )}
                  >
                    <span className="relative">
                      <Swatch theme={th} className="h-[52px] w-[76px]" />
                      {current === th && (
                        <span className="bg-pirinc text-vurgu-yazi absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full">
                          <Check aria-hidden className="size-3" strokeWidth={3} />
                        </span>
                      )}
                    </span>
                    {t.tema.names[th]}
                  </button>
                </li>
              ))}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Ayarlar > Görünüm: üç büyük kart. */
export function ThemeSection() {
  const t = useT();
  const current = useTheme();
  return (
    <>
      <p className="text-soluk mb-4 max-w-[62ch] text-sm">{t.tema.intro}</p>
      <ul className="m-0 grid list-none grid-cols-3 gap-3 p-0" data-testid="theme-cards">
        {THEMES.map((th) => (
          <li key={th}>
            <button
              type="button"
              aria-pressed={current === th}
              onClick={pick(th)}
              data-testid={`theme-card-${th}`}
              className={cn(
                "bg-card hover:border-soluk flex w-full cursor-pointer flex-col gap-3 rounded-xl border p-3 text-left transition-colors",
                current === th && "border-pirinc hover:border-pirinc",
              )}
            >
              <Swatch theme={th} className="h-[86px] w-full" />
              <span className="flex items-center justify-between gap-2">
                <span>
                  <span className="block text-sm font-semibold">{t.tema.names[th]}</span>
                  <span className="text-soluk block text-xs">{t.tema.descriptions[th]}</span>
                </span>
                {current === th && (
                  <span className="bg-pirinc text-vurgu-yazi grid size-5 shrink-0 place-items-center rounded-full">
                    <Check aria-hidden className="size-3" strokeWidth={3} />
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
