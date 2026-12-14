/**
 * Defter > Ay özeti kartı: ayın nereye ne kadar gittiği. Başlıkta Gider/Gelir seçici; içinde
 * seçilen tarafın halka grafiği ve kategori listesi, altta ayın geliri (+), gideri (−) ve neti.
 * Kapanmış ay gerçekleşeni, açık ay "şu ana kadar + planlanan"ı gösterir (planlanan kısım
 * soluk). Hesaplar `monthSummary.ts`'de; renk kategoriye bağlı (`--chart-*`, index.css).
 *
 * Erişilebilirlik: halka `role="img"` ve tam özet `aria-label` taşır; aynı veri yanında gerçek bir
 * liste olarak da okunur (dilim tek okuma yolu değildir). Liste satırına gelmek ya da odaklanmak
 * dilimi vurgular; tıklamak vurguyu sabitler.
 */
import { useId, useMemo, useState, type CSSProperties } from "react";
import type { IsoDate, Kurus } from "@/core";
import type { ScryeData } from "@/storage";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/react";
import type { Dict } from "@/i18n";
import { categoryLabel } from "./ledger";
import { amountsHidden, moneyBare, moneyShort, monthTitle } from "./model";
import {
  donutArcs,
  monthSummary,
  ringPath,
  type Arc,
  type SummarySide,
  type SummarySlice,
} from "./monthSummary";
import { Card, CardHead, CardTitle, chartColor, Segmented } from "./ledgerUi";

type Kind = "expense" | "income";

const OUTER = 48;
const INNER = 35;
/** Vurgulanan dilimin dışa kayması (viewBox birimi; 150 px'lik halkada ≈ 2.7 px). */
const LIFT = 1.8;

/** Dilimi kendi ortasının yönünde dışa iten kayma (`ringPath` ile aynı açı düzeni). */
function liftOf(arc: Arc): { x: string; y: string } {
  const a = (arc.start + arc.end) * Math.PI;
  const r = (n: number) => `${Math.round(n * 100) / 100}px`;
  return { x: r(Math.sin(a) * LIFT), y: r(-Math.cos(a) * LIFT) };
}

/**
 * Halkanın hafif 3D ışığı: dilimlerin üstüne binen iki yarı saydam katman. `tup` iç ve dış kenarı
 * hafifçe koyulaştırır (yuvarlak bir boru gibi), `ust` üstten aydınlatır, alta doğru gölgeler.
 * Yoğunluklar temadan gelir (`--halka-*`, index.css); açık temada daha yumuşaktır.
 */
function RingLight({ id }: { id: string }) {
  const k = (a: number) => ({ stopColor: "#000", stopOpacity: `calc(var(--halka-koyu) * ${a})` });
  const w = (a: number) => ({ stopColor: "#fff", stopOpacity: `calc(var(--halka-isik) * ${a})` });
  const inner = INNER / OUTER;
  return (
    <defs>
      <radialGradient id={`${id}-tup`} gradientUnits="userSpaceOnUse" cx={0} cy={0} r={OUTER}>
        <stop offset={inner} style={k(1)} />
        <stop offset={inner + 0.07} style={k(0.3)} />
        <stop offset={0.88} style={k(0)} />
        <stop offset={0.95} style={k(0.2)} />
        <stop offset={1} style={k(0.6)} />
      </radialGradient>
      <linearGradient
        id={`${id}-ust`}
        gradientUnits="userSpaceOnUse"
        x1={0}
        y1={-OUTER}
        x2={0}
        y2={OUTER}
      >
        <stop offset={0} style={w(1)} />
        <stop offset={0.42} style={w(0)} />
        <stop offset={0.62} style={k(0)} />
        <stop offset={1} style={k(0.55)} />
      </linearGradient>
    </defs>
  );
}

function colorOf(s: Pick<SummarySlice, "color">): string {
  return chartColor(s.color);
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
  const [picked, setPicked] = useState<Kind | null>(null);
  const s = useMemo(() => monthSummary(data, month, today), [data, month, today]);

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
    <Card aria-label={o.title} data-testid="ledger-summary">
      <CardHead>
        <CardTitle>{t.defter2.summaryTitle}</CardTitle>
        {!empty && (
          <Segmented<Kind>
            value={kind}
            onChange={setPicked}
            label={o.side}
            size="sm"
            data-testid="ledger-summary-side"
            options={[
              { value: "expense", label: o.expense },
              { value: "income", label: o.income },
            ]}
          />
        )}
      </CardHead>
      {empty ? (
        <p className="text-soluk m-0 py-4 text-sm" data-testid="ledger-summary-empty">
          {o.empty}
        </p>
      ) : side.total === 0 ? (
        <p className="text-soluk m-0 py-4 text-sm">
          {kind === "expense" ? o.noExpense : o.noIncome}
        </p>
      ) : (
        <Breakdown key={`${month}|${kind}`} side={side} kind={kind} month={month} />
      )}
      {!empty && (
        <>
          <div className="mt-4 grid grid-cols-3 border-t pt-3.5 text-center">
            <Foot label={o.income} value={signed(s.income.total, "income")} />
            <Foot label={o.expense} value={signed(s.expense.total, "expense")} />
            <Foot
              label={o.net}
              value={s.net < 0 ? moneyShort(s.net) : signed(s.net, "income")}
              className={s.net < 0 ? "text-muhur-acik" : s.net > 0 ? "text-yosun" : undefined}
            />
          </div>
          <p className="text-soluk-2 mt-3 mb-0 text-center text-xs">
            {tenseNote}
            {unpaid && <> {unpaid}</>}
          </p>
        </>
      )}
    </Card>
  );
}

function Foot({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="text-soluk min-w-0 text-xs">
      {label}
      <b className={cn("text-foreground mt-0.5 block truncate text-[15px] font-bold", className)}>
        {value}
      </b>
    </div>
  );
}

function Breakdown({ side, kind, month }: { side: SummarySide; kind: Kind; month: string }) {
  const t = useT();
  const o = t.ozet;
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const gid = `halka${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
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
    <div className="grid grid-cols-[150px_minmax(0,1fr)] items-center gap-[18px] max-sm:grid-cols-1">
      <div className="relative size-[150px] shrink-0">
        {/* Zemin gölgesi: halka yüzeyden çok az kalkık duruyormuş gibi. */}
        <span
          aria-hidden
          className="pointer-events-none absolute -bottom-2 left-1/2 h-4 w-[116px] -translate-x-1/2 rounded-[50%] bg-(--halka-zemin) blur-[7px]"
        />
        <svg
          viewBox="-50 -50 100 100"
          role="img"
          aria-label={label}
          className="absolute inset-0 size-full overflow-visible [filter:drop-shadow(var(--halka-golge))]"
          data-testid="ledger-summary-chart"
        >
          <RingLight id={gid} />
          {arcs.map((a, i) => {
            const slice = side.slices[i];
            if (!slice) return null;
            const fill = colorOf(slice);
            const on = activeSlice !== undefined && active === a.key;
            const dim = active !== null && activeSlice !== undefined && !on;
            const lift = on && arcs.length > 1 ? liftOf(a.whole) : null;
            const ring = ringPath(a.whole, OUTER, INNER);
            return (
              <g
                key={a.key}
                className={cn(
                  "transition-[opacity,translate] duration-200 ease-out motion-reduce:translate-none",
                  lift && "translate-x-(--kay-x) translate-y-(--kay-y)",
                )}
                style={
                  lift ? ({ "--kay-x": lift.x, "--kay-y": lift.y } as CSSProperties) : undefined
                }
                opacity={dim ? 0.3 : 1}
                onMouseEnter={() => setHover(a.key)}
                onMouseLeave={() => setHover(null)}
              >
                {!split && <path d={ring} fill={fill} />}
                {split && a.solid && <path d={ringPath(a.solid, OUTER, INNER)} fill={fill} />}
                {split && a.faded && (
                  <path d={ringPath(a.faded, OUTER, INNER)} fill={fill} fillOpacity={0.4} />
                )}
                {/* Işık: iç-dış kenar gölgesi ve üstten gelen parlaklık (renk değişmez, tonlanır). */}
                <path d={ring} fill={`url(#${gid}-tup)`} pointerEvents="none" />
                <path d={ring} fill={`url(#${gid}-ust)`} pointerEvents="none" />
                {arcs.length > 1 && (
                  <path
                    d={ring}
                    fill="none"
                    stroke="var(--chart-gap)"
                    strokeWidth={1.5}
                    strokeLinejoin="round"
                  />
                )}
              </g>
            );
          })}
        </svg>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-7 text-center"
        >
          {activeSlice ? (
            <>
              <span className="text-soluk w-full truncate text-[11px] font-semibold">
                {sliceName(activeSlice, t)}
              </span>
              <span className="text-[15px] leading-tight font-bold">
                {signed(activeSlice.value, kind)}
              </span>
              <span className="text-soluk text-[11px]">{o.percent(activeSlice.percent)}</span>
            </>
          ) : (
            <>
              <span className="text-soluk text-[11px] font-semibold">
                {kind === "expense" ? o.totalExpense : o.totalIncome}
              </span>
              <span className="text-[16px] leading-tight font-bold">
                {signed(side.total, kind)}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="min-w-0">
        <ul className="m-0 grid list-none gap-0.5 p-0" aria-label={o.legend(sideLabel)}>
          {side.slices.map((x) => {
            const on = active === x.key;
            const detail = [
              x.members.length > 0
                ? o.members(x.members.map((m) => categoryLabel(m)).join(", "))
                : null,
              !split || x.pending === 0
                ? null
                : x.actual === 0
                  ? o.planned(moneyShort(x.pending))
                  : `${o.sofar(moneyShort(x.actual))} · ${o.planned(moneyShort(x.pending))}`,
            ]
              .filter(Boolean)
              .join(". ");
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
                  title={detail || undefined}
                  className={cn(
                    "grid w-full cursor-pointer grid-cols-[10px_minmax(0,1fr)_auto_2.4rem] items-center gap-x-2 rounded-md px-1.5 py-1 text-left text-[13px] transition-colors",
                    on ? "bg-yuzey-2" : "hover:bg-yuzey-2/70",
                  )}
                  data-testid="ledger-summary-row"
                >
                  <span
                    aria-hidden
                    className="size-2.5 rounded-[3px]"
                    style={{ background: colorOf(x), opacity: split && x.actual === 0 ? 0.4 : 1 }}
                  />
                  <span className="min-w-0 truncate">
                    {sliceName(x, t)}
                    {detail && <span className="sr-only">. {detail}</span>}
                  </span>
                  <b className="text-right font-semibold">{moneyBare(x.value)}</b>
                  <span className="text-soluk-2 text-right text-xs">{o.percent(x.percent)}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {split && <p className="text-soluk-2 mt-1.5 mb-0 px-1.5 text-[11.5px]">{o.fadedNote}</p>}
      </div>
    </div>
  );
}
