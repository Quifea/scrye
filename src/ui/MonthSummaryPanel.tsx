/**
 * Defter > Ay özeti: ayın nereye ne kadar gittiği. Açılıp kapanan bölüm; başlıkta gelir (+),
 * gider (−) ve net, içinde seçilen tarafın (Gider/Gelir) halka grafiği ve kategori listesi.
 * Kapanmış ay gerçekleşeni, açık ay "şu ana kadar + planlanan"ı gösterir (planlanan kısım
 * soluk). Hesaplar `monthSummary.ts`'de; renkler `chart.css` değişkenlerinden.
 *
 * Erişilebilirlik: halka `role="img"` ve tam özet `aria-label` taşır; aynı veri altta gerçek bir
 * liste olarak da okunur (dilim tek okuma yolu değildir). Liste satırına gelmek ya da odaklanmak
 * dilimi vurgular; tıklamak vurguyu sabitler.
 */
import { useId, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import type { IsoDate, Kurus } from "@/core";
import type { ScryeData } from "@/storage";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/react";
import type { Dict } from "@/i18n";
import { categoryLabel } from "./ledger";
import { amountsHidden, moneyShort, monthTitle } from "./model";
import {
  donutArcs,
  monthSummary,
  ringPath,
  type SummarySide,
  type SummarySlice,
} from "./monthSummary";
import "./chart.css";

type Kind = "expense" | "income";

/** Bölümün açık/kapalı tercihi; cihazda tutulur, veri klasörüne yazılmaz. */
const OPEN_KEY = "scrye.ayOzeti";

function readOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) !== "0";
  } catch {
    return true;
  }
}

function writeOpen(open: boolean): void {
  try {
    localStorage.setItem(OPEN_KEY, open ? "1" : "0");
  } catch {
    // Depolama kapalıysa tercih yalnız bu oturumda geçerli.
  }
}

const OUTER = 48;
const INNER = 31;

function colorOf(s: Pick<SummarySlice, "color">): string {
  return s.color < 0 ? "var(--chart-other)" : `var(--chart-${(s.color % 8) + 1})`;
}

function sliceName(s: SummarySlice, t: Dict): string {
  return s.other ? s.category || t.categories.other : categoryLabel(s.category);
}

/** Gelir +, gider − kısa tutar. */
function signed(value: Kurus, kind: Kind): string {
  if (kind === "expense") return moneyShort(-value);
  return amountsHidden() || value === 0 ? moneyShort(value) : `+${moneyShort(value)}`;
}

export function MonthSummary({
  data,
  month,
  today,
}: {
  data: ScryeData;
  month: string;
  today: IsoDate;
}) {
  const t = useT();
  const o = t.ozet;
  const bodyId = useId();
  const [open, setOpen] = useState(readOpen);
  const [picked, setPicked] = useState<Kind | null>(null);
  const s = useMemo(() => monthSummary(data, month, today), [data, month, today]);

  const toggle = () => {
    writeOpen(!open);
    setOpen(!open);
  };
  const empty = s.income.total === 0 && s.expense.total === 0;
  const kind: Kind = picked ?? (s.expense.total > 0 || s.income.total === 0 ? "expense" : "income");
  const side = kind === "expense" ? s.expense : s.income;
  const tenseNote = s.tense === "past" ? o.closed : s.tense === "current" ? o.open : o.future;
  const unpaid =
    s.unpaid.expense > 0 || s.unpaid.income > 0
      ? o.unpaid(
          s.unpaid.expense > 0 ? moneyShort(s.unpaid.expense) : null,
          s.unpaid.income > 0 ? moneyShort(s.unpaid.income) : null,
        )
      : null;

  return (
    <section className="mb-6 border-b pb-4" aria-label={o.title} data-testid="ledger-summary">
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
        <h2 className="m-0">
          <button
            type="button"
            onClick={toggle}
            aria-expanded={open}
            aria-controls={bodyId}
            className="font-display flex cursor-pointer items-center gap-1.5 text-xl font-medium"
            data-testid="ledger-summary-toggle"
          >
            <ChevronRight
              aria-hidden
              className={cn("text-soluk size-4 transition-transform", open && "rotate-90")}
            />
            {o.title}
          </button>
        </h2>
        {!empty && (
          <p className="text-soluk m-0 flex flex-wrap gap-x-4 text-[15px]">
            <span>
              {o.income}{" "}
              <b className="text-foreground font-medium">{signed(s.income.total, "income")}</b>
            </span>
            <span>
              {o.expense}{" "}
              <b className="text-foreground font-medium">{signed(s.expense.total, "expense")}</b>
            </span>
            <span>
              {o.net}{" "}
              <b
                className={cn(
                  "font-medium",
                  s.net < 0 ? "text-muhur-acik" : s.net > 0 ? "text-yosun" : "text-foreground",
                )}
              >
                {s.net < 0 ? moneyShort(s.net) : signed(s.net, "income")}
              </b>
            </span>
          </p>
        )}
      </div>

      <div id={bodyId} hidden={!open} className="pt-2">
        <p className="text-soluk m-0 text-sm">
          {tenseNote}
          {unpaid && <> {unpaid}</>}
        </p>
        {empty ? (
          <p className="text-soluk mt-3 mb-0" data-testid="ledger-summary-empty">
            {o.empty}
          </p>
        ) : (
          <>
            <ToggleGroup
              value={[kind]}
              onValueChange={(v: string[]) => v[0] && setPicked(v[0] as Kind)}
              aria-label={o.side}
              className="mt-3 mb-3"
              data-testid="ledger-summary-side"
            >
              <ToggleGroupItem value="expense" className="text-soluk">
                {o.expense}
              </ToggleGroupItem>
              <ToggleGroupItem value="income" className="text-soluk">
                {o.income}
              </ToggleGroupItem>
            </ToggleGroup>
            {side.total === 0 ? (
              <p className="text-soluk m-0">{kind === "expense" ? o.noExpense : o.noIncome}</p>
            ) : (
              <Breakdown key={`${month}|${kind}`} side={side} kind={kind} month={month} />
            )}
          </>
        )}
      </div>
    </section>
  );
}

function Breakdown({ side, kind, month }: { side: SummarySide; kind: Kind; month: string }) {
  const t = useT();
  const o = t.ozet;
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const active = hover ?? pinned;
  const arcs = donutArcs(side.slices);
  const sideLabel = kind === "expense" ? o.expense : o.income;
  const activeSlice = side.slices.find((x) => x.key === active);
  // Gerçekleşen ve planlanan birlikteyse planlanan soluk çizilir; yalnız biri varsa tam renk.
  const split = side.actual > 0 && side.pending > 0;

  const label = o.chartLabel(
    monthTitle(month),
    sideLabel,
    signed(side.total, kind),
    side.slices
      .map((x) => o.chartPart(sliceName(x, t), signed(x.value, kind), o.percent(x.percent)))
      .join("; "),
  );

  return (
    <div className="flex flex-wrap items-start gap-x-10 gap-y-4">
      <div className="relative size-48 shrink-0">
        <svg
          viewBox="-50 -50 100 100"
          role="img"
          aria-label={label}
          className="absolute inset-0 size-full"
          data-testid="ledger-summary-chart"
        >
          {arcs.map((a, i) => {
            const slice = side.slices[i];
            if (!slice) return null;
            const fill = colorOf(slice);
            const dim = active !== null && activeSlice !== undefined && active !== a.key;
            return (
              <g
                key={a.key}
                className="transition-opacity duration-200"
                opacity={dim ? 0.3 : 1}
                onMouseEnter={() => setHover(a.key)}
                onMouseLeave={() => setHover(null)}
              >
                {!split && <path d={ringPath(a.whole, OUTER, INNER)} fill={fill} />}
                {split && a.solid && <path d={ringPath(a.solid, OUTER, INNER)} fill={fill} />}
                {split && a.faded && (
                  <path d={ringPath(a.faded, OUTER, INNER)} fill={fill} fillOpacity={0.4} />
                )}
                {arcs.length > 1 && (
                  <path
                    d={ringPath(a.whole, OUTER, INNER)}
                    fill="none"
                    stroke="var(--chart-gap)"
                    strokeWidth={1.25}
                    strokeLinejoin="round"
                  />
                )}
              </g>
            );
          })}
        </svg>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-10 text-center"
        >
          {activeSlice ? (
            <>
              <span className="text-soluk w-full truncate text-[13px]">
                {sliceName(activeSlice, t)}
              </span>
              <span className="font-display text-[19px] leading-tight font-medium">
                {signed(activeSlice.value, kind)}
              </span>
              <span className="text-soluk text-[13px]">{o.percent(activeSlice.percent)}</span>
            </>
          ) : (
            <>
              <span className="font-display text-[21px] leading-tight font-medium">
                {signed(side.total, kind)}
              </span>
              <span className="text-soluk text-[13px]">
                {kind === "expense" ? o.totalExpense : o.totalIncome}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="min-w-64 flex-1">
        <ul className="m-0 list-none p-0" aria-label={o.legend(sideLabel)}>
          {side.slices.map((x) => {
            const on = active === x.key;
            const detail =
              !split || x.pending === 0
                ? null
                : x.actual === 0
                  ? o.planned(moneyShort(x.pending))
                  : `${o.sofar(moneyShort(x.actual))} · ${o.planned(moneyShort(x.pending))}`;
            return (
              <li key={x.key}>
                <button
                  type="button"
                  aria-pressed={pinned === x.key}
                  onClick={() => setPinned(pinned === x.key ? null : x.key)}
                  onMouseEnter={() => setHover(x.key)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(x.key)}
                  onBlur={() => setHover(null)}
                  className={cn(
                    "grid w-full cursor-pointer grid-cols-[12px_1fr_auto_3.5rem] items-baseline gap-x-3 rounded-sm px-2 py-1.5 text-left text-[15px] transition-colors",
                    on ? "bg-accent" : "hover:bg-accent/60",
                  )}
                  data-testid="ledger-summary-row"
                >
                  <span
                    aria-hidden
                    className="size-3 translate-y-px self-center rounded-[3px]"
                    style={{ background: colorOf(x), opacity: split && x.actual === 0 ? 0.4 : 1 }}
                  />
                  <span className="min-w-0 truncate">{sliceName(x, t)}</span>
                  <span className="text-right font-medium">{signed(x.value, kind)}</span>
                  <span className="text-soluk text-right text-sm">{o.percent(x.percent)}</span>
                  {(detail || x.members.length > 0) && (
                    <span className="text-soluk col-span-2 col-start-2 text-[13px] leading-snug">
                      {x.members.length > 0 && (
                        <span className="block">
                          {o.members(x.members.map((m) => categoryLabel(m)).join(", "))}
                        </span>
                      )}
                      {detail && <span className="block">{detail}</span>}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        {split && <p className="text-soluk mt-2 mb-0 px-2 text-[13px]">{o.fadedNote}</p>}
      </div>
    </div>
  );
}
