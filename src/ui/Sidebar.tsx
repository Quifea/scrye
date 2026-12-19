/**
 * Sol kenar çubuğu (Faz 11): işaret, arama/komut, harcama ekle, bölümler, "ayna" (önümüzdeki
 * 30 günün bakiye şeridi) ve altta ayarlar, gizlilik, tema, daralt. Daraltılınca yalnız
 * simgeler kalır; seçim bu bilgisayarda (`scrye.kenar`) tutulur. Sağ kenardaki tutamaçla genişlik
 * fareyle (ya da odaklanıp ok tuşlarıyla) değişir; çok daraltınca simge moduna geçer, çift tık
 * varsayılana döner. Genişlik `scrye.kenarGenislik` anahtarında.
 */
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import {
  BookOpen,
  CalendarDays,
  Eye,
  EyeOff,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Repeat,
  Search,
  Settings,
} from "lucide-react";
import type { Forecast, Kurus } from "@/core";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/react";
import { Mark } from "./Mark";
import { mirrorOf, mirrorPath } from "./mirror";
import { bufferAlert } from "./buffer";
import { dayMonthShort, money } from "./model";
import { ThemeButton } from "./ThemePicker";
import {
  SIDEBAR_DEFAULT,
  SIDEBAR_NARROW,
  readSidebarWidth,
  resizeSidebar,
  stepSidebar,
} from "./sidebarWidth";

export type Page = "ledger" | "almanac" | "items" | "settings";

const COLLAPSE_KEY = "scrye.kenar";
const WIDTH_KEY = "scrye.kenarGenislik";

const NAV: { page: Page; icon: typeof BookOpen }[] = [
  { page: "ledger", icon: BookOpen },
  { page: "almanac", icon: CalendarDays },
  { page: "items", icon: Repeat },
];

interface Props {
  page: Page;
  onPage: (p: Page) => void;
  onSearch: () => void;
  onAdd: () => void;
  readOnly: boolean;
  hidden: boolean;
  onPrivacy: () => void;
  balance: Kurus;
  forecast: Forecast | null;
  /** "Altına inme" eşiği (Ayarlar); yoksa yalnız eksi gün uyarılır. */
  buffer?: Kurus;
}

export function Sidebar(props: Props) {
  const { page, onPage, onSearch, onAdd, readOnly, hidden, onPrivacy } = props;
  const t = useT();
  const k = t.kenar;
  const [narrow, setNarrowState] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "dar");
  const [width, setWidthState] = useState(() => readSidebarWidth(localStorage.getItem(WIDTH_KEY)));
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);
  const setNarrow = (n: boolean) => {
    localStorage.setItem(COLLAPSE_KEY, n ? "dar" : "genis");
    setNarrowState(n);
  };
  const setWidth = (w: number) => {
    localStorage.setItem(WIDTH_KEY, String(w));
    setWidthState(w);
  };
  const toggle = () => setNarrow(!narrow);
  const apply = (next: { narrow: boolean; width: number }) => {
    if (next.narrow !== narrow) setNarrow(next.narrow);
    if (!next.narrow && next.width !== width) setWidth(next.width);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startX: e.clientX, startWidth: narrow ? SIDEBAR_NARROW : width };
    setDragging(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    apply(resizeSidebar(d.startWidth + e.clientX - d.startX, width));
  };
  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current = null;
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };
  const onHandleKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = stepSidebar(e.key, { narrow, width });
    if (!next) return;
    e.preventDefault();
    apply(next);
  };
  const reset = () => {
    setNarrow(false);
    setWidth(SIDEBAR_DEFAULT);
  };
  const mirror = props.forecast ? mirrorOf(props.forecast, 30) : null;
  const warn = mirror?.firstNegative ?? null;
  // Eksi gün yoksa tampon: 30 günde eşiğin altına inilen ilk gün.
  const under =
    mirror && !warn
      ? bufferAlert(props.forecast!.days.slice(0, 30), props.buffer).firstBelow
      : null;

  return (
    <aside
      className={cn(
        "sticky top-(--ust,0px) flex h-[calc(100dvh-var(--ust,0px))] shrink-0 flex-col gap-1 border-r px-3 py-4",
        !dragging && "transition-[width] duration-200 ease-out motion-reduce:transition-none",
        narrow && "items-center",
      )}
      style={{ width: narrow ? SIDEBAR_NARROW : width }}
      data-testid="sidebar"
      data-narrow={narrow || undefined}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={k.resize}
        aria-valuemin={SIDEBAR_NARROW}
        aria-valuemax={360}
        aria-valuenow={narrow ? SIDEBAR_NARROW : width}
        tabIndex={0}
        title={k.resizeHint}
        data-testid="sidebar-resize"
        data-dragging={dragging || undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={reset}
        onKeyDown={onHandleKey}
        className="group absolute inset-y-0 -right-[5px] z-20 w-[9px] cursor-col-resize touch-none outline-none"
      >
        <span
          aria-hidden
          className="bg-pirinc/0 group-hover:bg-pirinc/50 group-focus-visible:bg-pirinc group-data-dragging:bg-pirinc absolute inset-y-0 left-[3px] w-[3px] rounded-full transition-colors"
        />
      </div>
      <div className={cn("mb-3 flex items-center gap-2", narrow ? "justify-center" : "px-2")}>
        <Mark compact={narrow} />
        {readOnly && !narrow && (
          <span className="text-muhur-acik ml-auto text-xs font-semibold">{t.shell.readOnly}</span>
        )}
      </div>

      <button
        type="button"
        onClick={onSearch}
        aria-label={t.shell.commandMenu}
        title={narrow ? t.shell.commandMenu : undefined}
        data-testid="search-button"
        className={cn(
          "bg-yuzey-2 text-soluk hover:text-foreground flex h-9 cursor-pointer items-center gap-2.5 rounded-full border text-[13px] transition-colors",
          narrow ? "w-9 justify-center" : "px-3.5",
        )}
      >
        <Search aria-hidden className="size-4 shrink-0" />
        {!narrow && (
          <>
            <span className="truncate">{k.search}</span>
            <kbd className="text-soluk-2 ml-auto shrink-0 font-sans whitespace-nowrap text-[11px] font-semibold">
              Ctrl K
            </kbd>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={onAdd}
        disabled={readOnly}
        data-testid="add-expense"
        aria-label={t.shell.addExpense}
        title={narrow ? t.shell.addExpense : undefined}
        className={cn(
          "bg-pirinc text-vurgu-yazi mt-2 flex h-9 cursor-pointer items-center justify-center gap-2 rounded-full text-sm font-semibold transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50",
          narrow ? "w-9" : "px-4",
        )}
      >
        <Plus aria-hidden className="size-4" />
        {!narrow && t.shell.addExpense}
      </button>

      <nav aria-label={t.shell.sections} className="mt-5 grid gap-0.5">
        {NAV.map(({ page: p, icon: Icon }) => (
          <NavItem
            key={p}
            active={page === p}
            narrow={narrow}
            label={t.shell.pages[p]}
            onClick={() => onPage(p)}
            testId={`nav-${p}`}
            icon={<Icon aria-hidden className="size-[18px]" />}
            dot={p === "almanac" && warn !== null}
          />
        ))}
      </nav>

      {mirror && !narrow && (
        <button
          type="button"
          onClick={() => onPage("almanac")}
          className="bg-card hover:border-soluk-2 mt-auto mb-3 cursor-pointer rounded-xl border p-3 text-left transition-colors"
          data-testid="mirror"
          aria-label={k.mirrorLabel}
        >
          <span className="text-soluk block text-[12px] font-medium">{k.mirror}</span>
          <span
            className={cn(
              "mt-0.5 block text-[17px] font-bold tracking-[-0.01em]",
              props.balance < 0 && "text-muhur-acik",
            )}
          >
            {money(props.balance)}
          </span>
          <Strip points={mirror.points} lowIndex={mirror.low.index} />
          <span
            className={cn(
              "block text-[12px] leading-snug",
              warn
                ? "text-muhur-acik font-semibold"
                : under
                  ? "text-pirinc font-semibold"
                  : "text-soluk",
            )}
            data-testid="mirror-note"
          >
            {warn
              ? k.negative(dayMonthShort(warn.date))
              : under
                ? k.belowBuffer(dayMonthShort(under))
                : k.low(dayMonthShort(mirror.low.date), money(mirror.low.balance))}
          </span>
        </button>
      )}

      <div className={cn("grid gap-0.5", (!mirror || narrow) && "mt-auto")}>
        <NavItem
          active={page === "settings"}
          narrow={narrow}
          label={t.shell.pages.settings}
          onClick={() => onPage("settings")}
          testId="nav-settings"
          icon={<Settings aria-hidden className="size-[18px]" />}
        />
      </div>
      <div
        className={cn(
          "mt-2 flex gap-1.5 border-t pt-3",
          narrow ? "flex-col items-center" : "items-center px-1",
        )}
      >
        <IconButton
          onClick={onPrivacy}
          pressed={hidden}
          label={hidden ? t.shell.showAmounts : t.shell.hideAmounts}
          testId="privacy-toggle"
          className={hidden ? "text-pirinc" : undefined}
        >
          {hidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </IconButton>
        <ThemeButton side={narrow ? "right" : "top"} align={narrow ? "end" : "start"} />
        <IconButton
          onClick={toggle}
          label={narrow ? k.expand : k.collapse}
          testId="sidebar-toggle"
          className={narrow ? undefined : "ml-auto"}
        >
          {narrow ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        </IconButton>
      </div>
    </aside>
  );
}

function NavItem({
  active,
  narrow,
  label,
  onClick,
  testId,
  icon,
  dot = false,
}: {
  active: boolean;
  narrow: boolean;
  label: string;
  onClick: () => void;
  testId: string;
  icon: ReactNode;
  dot?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      aria-label={narrow ? label : undefined}
      title={narrow ? label : undefined}
      data-testid={testId}
      className={cn(
        "relative flex h-10 cursor-pointer items-center gap-3 rounded-[10px] text-[14px] font-semibold transition-colors",
        narrow ? "w-10 justify-center" : "px-3",
        active ? "bg-pirinc/12 text-pirinc" : "text-soluk hover:text-foreground hover:bg-yuzey-2",
      )}
    >
      {icon}
      {!narrow && label}
      {dot && (
        <span
          aria-hidden
          className={cn(
            "bg-muhur absolute size-1.5 rounded-full",
            narrow ? "top-2 right-2" : "right-3",
          )}
        />
      )}
    </button>
  );
}

function IconButton({
  onClick,
  label,
  testId,
  pressed,
  className,
  children,
}: {
  onClick: () => void;
  label: string;
  testId: string;
  pressed?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      data-testid={testId}
      className={cn(
        "border-border bg-card text-soluk hover:text-foreground grid size-9 cursor-pointer place-items-center rounded-full border transition-colors",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Ayna şeridi: 30 günün kapanışı basamaklı çizgi; sıfır kesik çizgi, en düşük gün nokta. */
function Strip({ points, lowIndex }: { points: Kurus[]; lowIndex: number }) {
  const W = 200;
  const H = 38;
  const { line, zeroY, x, y } = mirrorPath(points, W, H, 4);
  const low = points[lowIndex]!;
  return (
    <span className="relative my-2 block h-[38px]" aria-hidden>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="block size-full overflow-visible"
      >
        {zeroY !== null && (
          <line
            x1={0}
            x2={W}
            y1={zeroY}
            y2={zeroY}
            stroke="var(--muhur)"
            strokeOpacity={0.6}
            strokeDasharray="3 3"
            vectorEffect="non-scaling-stroke"
          />
        )}
        <path
          d={line}
          fill="none"
          stroke="var(--pirinc)"
          strokeWidth={1.75}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {/* Nokta SVG dışında: şerit yatay esneyince yuvarlak kalsın. */}
      <span
        className={cn(
          "absolute size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-(--sayfa)",
          low < 0 ? "bg-muhur" : "bg-soluk",
        )}
        style={{ left: `${(x(lowIndex) / W) * 100}%`, top: y(low) }}
      />
    </span>
  );
}
