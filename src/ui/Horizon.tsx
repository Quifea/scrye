/**
 * Ufuk: Almanak'ın üstündeki bakiye çizgisi (30/60/90 gün). Tek çizgi, sıfırın altı mühür
 * kırmızısı, ilk eksi gün işaretli; üzerine gelince günün bakiyesi ve kalemleri, tıklayınca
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
import { dayMonth, dayMonthWeekday, money, moneyShort } from "./model";

const RANGES = [30, 60, 90] as const;
type Range = (typeof RANGES)[number];
const H = 130;
const TOP = 22;
const BOTTOM = 26;
const PAD_L = 6;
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
    const step = niceStep(hi - lo || 100_00);
    hi = Math.ceil(hi / step) * step;
    lo = Math.floor(lo / step) * step;
    if (lo === 0) lo = -step * 0.25;
    if (hi === 0) hi = step * 0.25;
    const x = (i: number) => PAD_L + (i / (n - 1)) * (W - PAD_L - PAD_R);
    const y = (v: number) => TOP + ((hi - v) / (hi - lo)) * (H - TOP - BOTTOM);
    const y0 = y(0);
    let line = `M${x(0)},${y(days[0]!.closing)}`;
    for (let i = 1; i < days.length; i++) line += ` L${x(i)},${y(days[i]!.closing)}`;
    const area = `${line} L${x(days.length - 1)},${y0} L${x(0)},${y0} Z`;
    let altLine: string | null = null;
    if (alt && alt.length === days.length) {
      altLine = `M${x(0)},${y(alt[0]!.closing)}`;
      for (let i = 1; i < alt.length; i++) altLine += ` L${x(i)},${y(alt[i]!.closing)}`;
    }
    const idx = days.flatMap((d, i) => (i < n && d.date.startsWith(month) ? [i] : []));
    const band =
      idx.length > 0 ? { x1: x(idx[0]!), x2: x(Math.min(idx.at(-1)! + 1, n - 1)) } : null;
    return { x, y, y0, line, area, band, altLine };
  }, [W, days, n, month, alt]);

  const choose = (r: Range) => {
    setRange(r);
    setDrawn((v) => v + 1);
  };
  const indexAt = (clientX: number, rect: DOMRect) => {
    const i = Math.round(((clientX - rect.left - PAD_L) / (W - PAD_L - PAD_R)) * (n - 1));
    return Math.max(0, Math.min(n - 1, i));
  };

  const first = summary.firstNegative;
  const firstIdx = first ? days.findIndex((d) => d.date === first) : -1;
  const hovered = hover !== null ? days[hover] : undefined;

  return (
    <section className="mb-5" aria-label={h.label} data-testid="horizon">
      <div className="text-soluk flex items-center justify-between gap-4 text-sm">
        <span>
          <b className="font-display text-foreground text-[17px] font-medium">{h.title}</b> ·{" "}
          {h.hint}
        </span>
        <div className="flex overflow-hidden rounded-md border" role="group" aria-label={h.range}>
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => choose(r)}
              className={cn(
                // Kutu `overflow-hidden`; odak çizgisi içeride çizilir ki kesilmesin.
                "cursor-pointer px-3 py-0.5 text-sm not-first:border-l focus-visible:-outline-offset-2",
                range === r ? "bg-pirinc text-primary-foreground font-bold" : "text-soluk",
              )}
            >
              {h.days(r)}
            </button>
          ))}
        </div>
      </div>

      <p
        className="font-display mt-1 text-base leading-snug font-medium italic"
        data-testid="horizon-warning"
      >
        {first ? (
          <>
            <span className="text-muhur-acik not-italic">
              {h.goesNegative(dateLocative(first))}
            </span>
            {summary.recovery ? h.recovers(dateLocative(summary.recovery)) : h.noRecovery(n)}
          </>
        ) : (
          <>{h.staysPositive(n)}</>
        )}
        <small className="text-soluk mt-0.5 block font-sans text-sm not-italic">
          {summary.negativeSpells > 1 && h.spells(n, summary.negativeSpells)}
          {(first ? h.worst : h.lowest)(
            dayMonth(summary.worst.date),
            moneyShort(summary.worst.balance),
          )}
        </small>
        {compare && compareText && (
          <small
            className="text-pirinc mt-0.5 block font-sans text-sm not-italic"
            data-testid="scenario-text"
          >
            {compareText(n)}
          </small>
        )}
      </p>
      {scenario}

      <div ref={box} className="horizon relative">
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
                <rect x={PAD_L} y={0} width={W - PAD_L - PAD_R + 2} height={H} />
              </clipPath>
              <clipPath id="hz-above">
                <rect className="hz-anim" x={0} width={W} y={0} height={geo.y0} />
              </clipPath>
              <clipPath id="hz-below">
                <rect className="hz-anim" x={0} width={W} y={geo.y0} height={H - geo.y0} />
              </clipPath>
              <linearGradient id="hz-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="var(--kemik)" stopOpacity="0.13" />
                <stop offset="1" stopColor="var(--kemik)" stopOpacity="0" />
              </linearGradient>
            </defs>

            {geo.band && (
              <rect
                x={geo.band.x1}
                y={TOP - 18}
                width={Math.max(2, geo.band.x2 - geo.band.x1)}
                height={H - TOP - BOTTOM + 18}
                rx={4}
                fill="color-mix(in srgb, var(--pirinc) 8%, transparent)"
              />
            )}

            <g key={drawn} className={drawn ? "hz-fade" : undefined}>
              <text className="fill-pirinc text-[13px]" x={geo.x(0)} y={H - 6}>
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
                    />
                    <text className="fill-soluk text-[13px]" x={geo.x(i) + 6} y={H - 6}>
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
                fill="color-mix(in srgb, var(--muhur) 26%, transparent)"
                clipPath="url(#hz-below)"
                {...pathProps(geo.area)}
              />
              <path
                className="hz-anim"
                fill="none"
                stroke="var(--kemik)"
                strokeWidth={2}
                strokeLinejoin="round"
                clipPath="url(#hz-above)"
                {...pathProps(geo.line)}
              />
              <path
                className="hz-anim"
                fill="none"
                stroke="var(--muhur-acik)"
                strokeWidth={2.2}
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
              x1={PAD_L}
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
              stroke="var(--murekkep)"
              strokeWidth={2}
            />
            {firstIdx >= 0 && firstIdx < n && (
              <g key={`m${drawn}`} className={drawn ? "hz-fade" : undefined}>
                <circle
                  cx={geo.x(firstIdx)}
                  cy={geo.y0}
                  r={6.5}
                  fill="var(--muhur)"
                  stroke="var(--murekkep)"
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
                  fill={hovered.closing < 0 ? "var(--muhur-acik)" : "var(--kemik)"}
                  stroke="var(--murekkep)"
                  strokeWidth={2}
                />
              </g>
            )}

            <rect
              x={PAD_L}
              y={0}
              width={W - PAD_L - PAD_R}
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
      className="bg-sayfa pointer-events-none absolute z-10 rounded-md border px-2.5 py-1.5 text-[13.5px] leading-snug shadow-lg"
      style={{ left, top: Math.max(0, Math.min(y - 20, H - 60)), width: TIP_W }}
      data-testid="horizon-tip"
    >
      <span className="text-soluk">{dayMonthWeekday(day.date as IsoDate)}</span>
      <b
        className={cn(
          "font-display block text-base font-medium",
          day.closing < 0 && "text-muhur-acik",
        )}
      >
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
