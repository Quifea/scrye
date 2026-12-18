/**
 * Tema seçici: üst çubukta palet düğmesi (açılır üç örnek) ve Ayarlar > Görünüm'de üç kart ile
 * geçiş biçimi seçimi. Tema, seçili biçimle tıklanan örnekten başlayarak uygulanır (bkz. theme.ts,
 * themeTransition.ts).
 */
import { Popover } from "@base-ui/react/popover";
import { Check, Palette, Shuffle } from "lucide-react";
import { useState, useSyncExternalStore, type MouseEvent } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/react";
import { originOf, setTheme, SWATCHES, THEMES, useTheme, type Theme } from "./theme";
import { setTransition, TRANSITIONS, useTransition, type Transition } from "./themeTransition";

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

/** Kenar çubuğu: palet düğmesi ve açılır dört tema. */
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
      <TransitionPicker />
    </>
  );
}

const REDUCED = "(prefers-reduced-motion: reduce)";

function subscribeReduced(fn: () => void): () => void {
  const mq = typeof window === "undefined" ? undefined : window.matchMedia?.(REDUCED);
  mq?.addEventListener("change", fn);
  return () => mq?.removeEventListener("change", fn);
}

const reducedNow = () =>
  typeof window !== "undefined" && window.matchMedia?.(REDUCED).matches === true;

/** Sistemde hareket azaltma açık mı (değişince yeniden çizer). */
function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReduced, reducedNow, () => false);
}

/** Ayarlar > Görünüm > Geçiş: altı biçim, her birinin yanında küçük önizleme. */
function TransitionPicker() {
  const t = useT();
  const current = useTransition();
  const reduced = useReducedMotion();
  return (
    <div className="mt-6 border-t pt-5">
      <h3 className="m-0 text-sm font-bold">{t.tema.transition}</h3>
      <p className="text-soluk mt-1 mb-3 max-w-[62ch] text-sm">{t.tema.transitionIntro}</p>
      <ul
        className="m-0 grid list-none grid-cols-3 gap-2 p-0 max-sm:grid-cols-2"
        aria-label={t.tema.transition}
        data-testid="transition-options"
      >
        {TRANSITIONS.map((tr) => {
          const on = current === tr;
          return (
            <li key={tr}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => setTransition(tr)}
                data-testid={`transition-${tr}`}
                className={cn(
                  "group bg-card hover:border-soluk flex w-full cursor-pointer items-center gap-3 rounded-xl border p-2.5 text-left transition-colors",
                  on && "border-pirinc hover:border-pirinc",
                )}
              >
                <TransitionPreview kind={tr} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{t.tema.transitions[tr]}</span>
                  <span className="text-soluk block text-xs leading-snug">
                    {t.tema.transitionHints[tr]}
                  </span>
                </span>
                {on && (
                  <span className="bg-pirinc text-vurgu-yazi grid size-5 shrink-0 place-items-center rounded-full">
                    <Check aria-hidden className="size-3" strokeWidth={3} />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {reduced && (
        <p className="text-soluk-2 mt-2.5 mb-0 text-xs" data-testid="transition-reduced">
          {t.tema.reducedNote}
        </p>
      )}
    </div>
  );
}

/** Önizlemedeki yeni tema şekli: üstüne gelince geçişin yönünde biraz ilerler. */
const SHAPE =
  "fill-pirinc transition-transform duration-500 ease-out [transform-box:fill-box] motion-reduce:transition-none";

/**
 * Küçük önizleme: koyu dikdörtgen eski ekran, vurgu renkli şekil gelen tema. Şekiller biçimin
 * ortasındaki bir anı gösterir; düğmenin üstüne gelince sona doğru ilerler.
 */
function TransitionPreview({ kind }: { kind: Transition }) {
  return (
    <svg
      viewBox="0 0 56 38"
      aria-hidden
      className="bg-yuzey-2 h-[38px] w-[56px] shrink-0 overflow-hidden rounded-[8px] border"
    >
      {kind === "daire" && (
        <circle
          cx="50"
          cy="6"
          r="24"
          className={cn(SHAPE, "origin-center group-hover:scale-[1.9]")}
        />
      )}
      {kind === "merkez" && (
        <ellipse
          cx="28"
          cy="19"
          rx="13"
          ry="9"
          className={cn(SHAPE, "origin-center group-hover:scale-[2.4]")}
        />
      )}
      {kind === "silme" && (
        <polygon
          points="34,0 80,0 80,38 26,38"
          className={cn(SHAPE, "group-hover:-translate-x-[22px]")}
        />
      )}
      {kind === "dalga" && (
        <path
          d="M80 0H32c-6 5 6 9 0 13s6 8 0 12 6 9 0 13h48Z"
          className={cn(SHAPE, "group-hover:-translate-x-[24px]")}
        />
      )}
      {kind === "yok" && <rect x="28" y="0" width="28" height="38" className="fill-pirinc" />}
      {kind === "rastgele" && (
        <>
          <circle cx="56" cy="0" r="16" className="fill-pirinc opacity-35" />
          <polygon points="0,38 0,22 18,38" className="fill-pirinc opacity-35" />
          <g className="origin-center transition-transform duration-500 ease-out [transform-box:fill-box] group-hover:rotate-180 motion-reduce:transition-none">
            <Shuffle x={18} y={9} size={20} className="text-pirinc" />
          </g>
        </>
      )}
    </svg>
  );
}
