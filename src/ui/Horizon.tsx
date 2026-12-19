/**
 * Ufuk: Takvim'deki bakiye çizgisi kartı (30/60/90 gün). Tek ince vurgu çizgisi, sıfırın altı
 * eksi rengi, silik yatay ızgara ve solda tutar etiketleri, ilk eksi gün işaretli; üzerine gelince günün bakiyesi ve kalemleri, tıklayınca
 * takvim o aya geçer. Grafik elle SVG; bağımlılık yok.
 *
 * Hareket: aralık değişince 90 noktanın hepsi yerinde kalır, yalnız x ölçeği değişir; böylece
 * yol komutları aynı kalır ve CSS `d` geçişi çizgiyi kaydırır. `d` hem öznitelik hem stil olarak
 * verilir: CSS `d` desteklemeyen motorda (WebKit) çizgi yine görünür, yalnız kaymaz.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Forecast, IsoDate } from "@/core";
import { cn } from "@/lib/utils";
import { dateLocative, horizonSummary } from "./dashboard";
import { useT } from "@/i18n/react";
import { currencySymbol } from "./currency";
import { dayMonth, dayMonthWeekday, money, moneyShort } from "./model";

const RANGES = [30, 60, 90] as const;
type Range = (typeof RANGES)[number];
const H = 180;
const TOP = 22;
const BOTTOM = 26;
const PAD_R = 12;

interface Props {
  forecast: Forecast;
  /** Takvimde açık ay ("2026-12"); ufukta hafifçe vurgulanır. */
  month: string;
  setMonth: (ym: string) => void;
  /** Senaryo tahmini: varsa ikinci, kesik pirinç çizgi. */
  compare?: Forecast | null;
  /** Senaryo satırı (uyarının altında). */
  scenario?: ReactNode;
  /** Senaryo farkı, tek cümle. */
  compareText?: (n: number) => string;
}

function useWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

function niceStep(span: number): number {
  const raw = span / 3;
  const mag = 10 ** Math.floor(Math.log10(raw));
  for (const s of [1, 2, 2.5, 5, 10]) if (raw <= s * mag) return s * mag;
  return 10 * mag;
}

/** `d` öznitelik + stil (geçiş için). */
function pathProps(d: string): { d: string; style: CSSProperties } {
  return { d, style: { d: `path("${d}")` } as CSSProperties };
}

export function Horizon({ forecast, month, setMonth, compare, scenario, compareText }: Props) {
  const t = useT();
  const h = t.horizon;
  const [range, setRange] = useState<Range>(90);
  const [hover, setHover] = useState<number | null>(null);
  const [drawn, setDrawn] = useState(0); // aralık değişince etiketler solarak gelsin
  const box = useRef<HTMLDivElement>(null);
  const W = useWidth(box);
  // CHF gibi geniş simgelerde etiket grafiğin solundan taşmasın.
  const padLeft = currencySymbol().length > 1 ? 92 : 64;

  const days = useMemo(() => forecast.days.slice(0, 90), [forecast]);
  const n = Math.min(range, days.length);
  const summary = useMemo(() => horizonSummary(forecast, n), [forecast, n]);

  const alt = useMemo(() => compare?.days.slice(0, days.length) ?? null, [compare, days.length]);

  const geo = useMemo(() => {
    if (W === 0 || days.length < 2) return null;
    const vis = [
      ...days.slice(0, n).map((d) => d.closing),
      ...(alt ?? []).slice(0, n).map((d) => d.closing),
    ];
    let hi = Math.max(...vis, 0);
    let lo = Math.min(...vis, 0);
    // Çok küçük bakiyelerde bile eksen etiketleri tam kuruş olmalı.
    const step = Math.ceil(niceStep(hi - lo || 100_00));
    hi = Math.ceil(hi / step) * step;
    lo = Math.floor(lo / step) * step;
    if (lo === 0) lo = -step * 0.25;
    if (hi === 0) hi = step * 0.25;
    const x = (i: number) => padLeft + (i / (n - 1)) * (W - padLeft - PAD_R);
    const y = (v: number) => TOP + ((hi - v) / (hi - lo)) * (H - TOP - BOTTOM);
    const y0 = y(0);
    let line = `M${x(0)},${y(days[0]!.closing)}`;
    for (let i = 1; i < days.length; i++) line += ` L${x(i)},${y(days[i]!.closing)}`;
    const area = `${line} L${x(days.length - 1)},${y0} L${x(0)},${y0} Z`;
    const ticks: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
    let altLine: string | null = null;
    if (alt && alt.length === days.length) {
      altLine = `M${x(0)},${y(alt[0]!.closing)}`;
      for (let i = 1; i < alt.length; i++) altLine += ` L${x(i)},${y(alt[i]!.closing)}`;
    }
    const idx = days.flatMap((d, i) => (i < n && d.date.startsWith(month) ? [i] : []));
    const band =
      idx.length > 0 ? { x1: x(idx[0]!), x2: x(Math.min(idx.at(-1)! + 1, n - 1)) } : null;
    return { x, y, y0, line, area, band, altLine, ticks };
  }, [W, days, n, month, alt, padLeft]);

  const choose = (r: Range) => {
    setRange(r);
    setDrawn((v) => v + 1);
  };
  const indexAt = (clientX: number, rect: DOMRect) => {
    const i = Math.round(((clientX - rect.left - padLeft) / (W - padLeft - PAD_R)) * (n - 1));
    return Math.max(0, Math.min(n - 1, i));
  };

  const first = summary.firstNegative;
  const firstIdx = first ? days.findIndex((d) => d.date === first) : -1;
  const hovered = hover !== null ? days[hover] : undefined;

  return (
    <section
      className="bg-card mt-4 rounded-xl border p-5 shadow-(--golge)"
      aria-label={h.label}
      data-testid="horizon"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-base font-bold tracking-[-0.01em]">
            {h.title}
            <span className="text-soluk ml-2 text-xs font-medium">{h.hint}</span>
          </h2>
          <p className="mt-1 text-sm leading-snug font-semibold" data-testid="horizon-warning">
            {first ? (
              <>
                <span className="text-muhur-acik">{h.goesNegative(dateLocative(first))}</span>
                {summary.recovery ? h.recovers(dateLocative(summary.recovery)) : h.noRecovery(n)}
              </>
            ) : (
              <>{h.staysPositive(n)}</>
            )}
            <small className="text-soluk mt-0.5 block text-[13px] font-normal">
              {summary.negativeSpells > 1 && h.spells(n, summary.negativeSpells)}
              {(first ? h.worst : h.lowest)(
                dayMonth(summary.worst.date),
                moneyShort(summary.worst.balance),
              )}
            </small>
            {compare && compareText && (
              <small
                className="text-pirinc mt-0.5 block text-[13px] font-medium"
                data-testid="scenario-text"
              >
                {compareText(n)}
              </small>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div
            className="bg-card inline-flex rounded-full border p-[3px]"
            role="group"
            aria-label={h.range}
          >
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={range === r}
                onClick={() => choose(r)}
                className={cn(
                  "cursor-pointer rounded-full px-3.5 py-1 text-[13px] font-semibold transition-colors",
                  range === r
                    ? "bg-yuzey-2 text-foreground shadow-[inset_0_0_0_1px_var(--cizgi)]"
                    : "text-soluk hover:text-foreground",
                )}
              >
                {h.days(r)}
              </button>
            ))}
          </div>
        </div>
      </div>
      {scenario && <div className="mt-2">{scenario}</div>}

      <div ref={box} className="horizon relative mt-3">
        {geo && (
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width={W}
            height={H}
            role="img"
            aria-label={h.chartLabel(n)}
            className="block overflow-visible"
          >
            <defs>
              <clipPath id="hz-plot">
                <rect x={padLeft} y={0} width={W - padLeft - PAD_R + 2} height={H} />
              </clipPath>
              <clipPath id="hz-above">
                <rect className="hz-anim" x={0} width={W} y={0} height={geo.y0} />
              </clipPath>
              <clipPath id="hz-below">
                <rect className="hz-anim" x={0} width={W} y={geo.y0} height={H - geo.y0} />
              </clipPath>
              <linearGradient id="hz-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="var(--pirinc)" stopOpacity="0.2" />
                <stop offset="1" stopColor="var(--pirinc)" stopOpacity="0" />
              </linearGradient>
            </defs>

            <g key={`g${drawn}`} className={drawn ? "hz-fade" : undefined}>
              {geo.ticks.map((v) => (
                <g key={v}>
                  {v !== 0 && (
                    <line
                      x1={padLeft}
                      x2={W - PAD_R}
                      y1={geo.y(v)}
                      y2={geo.y(v)}
                      stroke="var(--cizgi)"
                      strokeOpacity={0.7}
                    />
                  )}
                  <text
                    className="fill-soluk-2 text-[11px] font-medium"
                    x={padLeft - 10}
                    y={geo.y(v) + 4}
                    textAnchor="end"
                  >
                    {moneyShort(v)}
                  </text>
                </g>
              ))}
            </g>

            {geo.band && (
              <rect
                x={geo.band.x1}
                y={TOP - 18}
                width={Math.max(2, geo.band.x2 - geo.band.x1)}
                height={H - TOP - BOTTOM + 18}
                rx={4}
                fill="color-mix(in srgb, var(--pirinc) 6%, transparent)"
              />
            )}

            <g key={drawn} className={drawn ? "hz-fade" : undefined}>
              <text className="fill-pirinc text-xs font-semibold" x={geo.x(0)} y={H - 6}>
                {h.today}
              </text>
              {days.slice(0, n).map((d, i) =>
                i > 0 && d.date.endsWith("-01") ? (
                  <g key={d.date}>
                    <line
                      x1={geo.x(i)}
                      x2={geo.x(i)}
                      y1={TOP - 10}
                      y2={H - BOTTOM}
                      stroke="var(--cizgi)"
                      strokeDasharray="2 4"
                    />
                    <text className="fill-soluk text-xs font-medium" x={geo.x(i) + 6} y={H - 6}>
                      {dayMonth(d.date)}
                    </text>
                  </g>
                ) : null,
              )}
            </g>

            <g clipPath="url(#hz-plot)">
              <path
                className="hz-anim"
                fill="url(#hz-fill)"
                clipPath="url(#hz-above)"
                {...pathProps(geo.area)}
              />
              <path
                className="hz-anim"
                fill="color-mix(in srgb, var(--muhur) 22%, transparent)"
                clipPath="url(#hz-below)"
                {...pathProps(geo.area)}
              />
              <path
                className="hz-anim"
                fill="none"
                stroke="var(--pirinc)"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                clipPath="url(#hz-above)"
                {...pathProps(geo.line)}
              />
              <path
                className="hz-anim"
                fill="none"
                stroke="var(--muhur-acik)"
                strokeWidth={2}
                strokeLinejoin="round"
                clipPath="url(#hz-below)"
                {...pathProps(geo.line)}
              />
              {geo.altLine && (
                <path
                  className="hz-anim hz-fade"
                  fill="none"
                  stroke="var(--pirinc)"
                  strokeWidth={1.8}
                  strokeDasharray="5 4"
                  strokeLinejoin="round"
                  data-testid="scenario-line"
                  {...pathProps(geo.altLine)}
                />
              )}
            </g>
            <line
              x1={padLeft}
              x2={W - PAD_R}
              y1={geo.y0}
              y2={geo.y0}
              stroke="var(--soluk)"
              strokeOpacity={0.6}
              strokeDasharray="3 4"
            />

            <circle
              cx={geo.x(0)}
              cy={geo.y(days[0]!.closing)}
              r={4}
              fill="var(--pirinc)"
              stroke="var(--sayfa)"
              strokeWidth={2}
            />
            {firstIdx >= 0 && firstIdx < n && (
              <g key={`m${drawn}`} className={drawn ? "hz-fade" : undefined}>
                <circle
                  cx={geo.x(firstIdx)}
                  cy={geo.y0}
                  r={6.5}
                  fill="var(--muhur)"
                  stroke="var(--sayfa)"
                  strokeWidth={2}
                />
                <text
                  className="hz-halo fill-muhur-acik text-sm font-medium"
                  x={geo.x(firstIdx) + (geo.x(firstIdx) > W * 0.75 ? -12 : 12)}
                  y={geo.y0 - 12}
                  textAnchor={geo.x(firstIdx) > W * 0.75 ? "end" : "start"}
                >
                  {h.negMark(dayMonth(days[firstIdx]!.date))}
                </text>
              </g>
            )}

            {hovered && hover !== null && (
              <g pointerEvents="none">
                <line
                  x1={geo.x(hover)}
                  x2={geo.x(hover)}
                  y1={8}
                  y2={H - BOTTOM}
                  stroke="var(--soluk)"
                  strokeOpacity={0.5}
                />
                <circle
                  cx={geo.x(hover)}
                  cy={geo.y(hovered.closing)}
                  r={5}
                  fill={hovered.closing < 0 ? "var(--muhur-acik)" : "var(--pirinc)"}
                  stroke="var(--sayfa)"
                  strokeWidth={2}
                />
              </g>
            )}

            <rect
              x={padLeft}
              y={0}
              width={W - padLeft - PAD_R}
              height={H}
              fill="transparent"
              className="cursor-pointer"
              data-testid="horizon-hit"
              onMouseMove={(e) =>
                setHover(indexAt(e.clientX, e.currentTarget.getBoundingClientRect()))
              }
              onMouseLeave={() => setHover(null)}
              onClick={(e) => {
                const i = indexAt(e.clientX, e.currentTarget.getBoundingClientRect());
                setMonth(days[i]!.date.slice(0, 7));
              }}
            />
          </svg>
        )}
        {geo && hovered && hover !== null && (
          <Tip day={hovered} x={geo.x(hover)} y={geo.y(hovered.closing)} width={W} />
        )}
      </div>
    </section>
  );
}

function Tip({
  day,
  x,
  y,
  width,
}: {
  day: Forecast["days"][number];
  x: number;
  y: number;
  width: number;
}) {
  const grouped = new Map<string, { amount: number; count: number }>();
  for (const e of day.events) {
    const g = grouped.get(e.name) ?? { amount: 0, count: 0 };
    g.amount += e.amount;
    g.count += 1;
    grouped.set(e.name, g);
  }
  const TIP_W = 200;
  const left = x + 14 + TIP_W > width ? x - 14 - TIP_W : x + 14;
  return (
    <div
      className="bg-popover pointer-events-none absolute z-10 rounded-lg border px-3 py-2 text-[13px] leading-snug shadow-xl"
      style={{ left, top: Math.max(0, Math.min(y - 20, H - 60)), width: TIP_W }}
      data-testid="horizon-tip"
    >
      <span className="text-soluk text-xs font-medium">{dayMonthWeekday(day.date as IsoDate)}</span>
      <b className={cn("block text-[15px] font-bold", day.closing < 0 && "text-muhur-acik")}>
        {money(day.closing)}
      </b>
      {[...grouped].map(([name, g]) => (
        <div key={name} className="text-soluk flex justify-between gap-3">
          <span className="truncate">
            {name}
            {g.count > 1 && ` ×${g.count}`}
          </span>
          <span>{money(g.amount, { signed: true })}</span>
        </div>
      ))}
    </div>
  );
}
