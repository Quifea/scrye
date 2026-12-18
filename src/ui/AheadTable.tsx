/**
 * Defter > 12 ay: bu ay ve sonraki 11 ayın gelir, gider, net ve ay sonu bakiyesi. Üstte tek
 * cümlelik hüküm (artıda mı, nerede eksiye düşüyor); her satırın sonunda ay sonu bakiyesinin
 * sıfıra göre çubuğu. Satıra tıklayınca o ayın defteri açılır. Sayılar `ahead.ts`.
 */
import type { IsoDate, Kurus } from "@/core";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/react";
import type { AheadMonth, AheadSummary } from "./ahead";
import { Card } from "./ledgerUi";
import { dayMonthShort, money, moneyShort, monthTitle } from "./model";

const TH = "text-soluk-2 px-3 pb-2 text-xs font-bold tracking-[0.06em] uppercase";

export function AheadTable({
  summary,
  onPick,
  buffer,
  periodic = false,
}: {
  summary: AheadSummary;
  onPick: (ym: string) => void;
  /** Satırlar takvim ayı değil, ayın belli bir gününden başlayan dönemler. */
  periodic?: boolean;
  /** "Altına inme" eşiği ve 12 ayda altına inilen ilk gün; eksi gün yoksa hüküm buna göre uyarır. */
  buffer?: { amount: Kurus; firstBelow: IsoDate | null };
}) {
  const t = useT();
  const a = t.ahead;
  const { months, totals } = summary;
  const lowest = months.reduce<AheadMonth["low"] | null>(
    (lo, m) => (lo === null || m.low.balance < lo.balance ? m.low : lo),
    null,
  );
  const refYear = months[0]?.start.slice(0, 4) ?? "";
  const label = (m: AheadMonth) => (periodic ? periodLabel(m, refYear) : monthTitle(m.month));
  const negMonth = months.find((m) => m.month === summary.firstNegativeMonth);
  const verdict = negMonth
    ? periodic
      ? a.negativePeriod(label(negMonth))
      : a.negativeMonth(label(negMonth))
    : summary.firstNegativeDay
      ? a.negativeDay(dayMonthShort(summary.firstNegativeDay))
      : buffer?.firstBelow
        ? a.belowBuffer(dayMonthShort(buffer.firstBelow), money(buffer.amount))
        : lowest
          ? (periodic ? a.allPositivePeriods : a.allPositive)(
              months.length,
              dayMonthShort(lowest.date),
              money(lowest.balance),
            )
          : "";
  const warn = summary.firstNegativeMonth !== null || summary.firstNegativeDay !== null;
  const caution = !warn && !!buffer?.firstBelow;

  // Çubuk ölçeği: sıfır çizgisi en eksi ve en artı ay sonu arasında orantılı yerde.
  const lo = Math.min(0, ...months.map((m) => m.closing));
  const hi = Math.max(0, ...months.map((m) => m.closing));
  const span = hi - lo || 1;
  const zero = ((0 - lo) / span) * 100;

  return (
    <Card aria-label={a.title} className="pt-4">
      <p
        className={cn(
          "m-0 mb-4 px-1 text-[15px] font-semibold",
          warn ? "text-muhur-acik" : caution ? "text-pirinc" : "text-foreground",
        )}
        data-testid="ahead-verdict"
      >
        {verdict}
      </p>
      <div className="overflow-x-auto">
        <table
          className="w-full min-w-[760px] border-collapse text-[14px]"
          data-testid="ledger-ahead"
        >
          <thead>
            <tr className="border-b">
              <th scope="col" className={cn(TH, "text-left")}>
                {periodic ? a.period : a.month}
              </th>
              <th scope="col" className={cn(TH, "text-right")}>
                {t.common.income}
              </th>
              <th scope="col" className={cn(TH, "text-right")}>
                {a.expense}
              </th>
              <th scope="col" className={cn(TH, "text-right")}>
                {t.ledger.net}
              </th>
              <th scope="col" className={cn(TH, "text-right")}>
                {periodic ? a.periodEnd : a.closing}
              </th>
              <th scope="col" className={cn(TH, "w-[30%]")}>
                <span className="sr-only">{a.bar}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <Row key={m.start} m={m} label={label(m)} zero={zero} span={span} onPick={onPick} />
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t">
              <th scope="row" className="px-3 pt-3 text-left font-bold">
                {periodic ? a.periodTotal(months.length) : a.total(months.length)}
              </th>
              <td className="px-3 pt-3 text-right font-semibold whitespace-nowrap">
                {moneyShort(totals.income)}
              </td>
              <td className="px-3 pt-3 text-right font-semibold whitespace-nowrap">
                {moneyShort(-totals.expense)}
              </td>
              <td
                className={cn(
                  "px-3 pt-3 text-right font-bold whitespace-nowrap",
                  totals.net < 0 ? "text-muhur-acik" : totals.net > 0 && "text-yosun",
                )}
              >
                {signed(totals.net)}
              </td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-soluk-2 m-0 mt-3 px-1 text-xs">{a.note}</p>
    </Card>
  );
}

function Row({
  m,
  label,
  zero,
  span,
  onPick,
}: {
  m: AheadMonth;
  label: string;
  zero: number;
  span: number;
  onPick: (ym: string) => void;
}) {
  const t = useT();
  const a = t.ahead;
  const negative = m.closing < 0;
  const dip = !negative && m.low.balance < 0;
  const width = (Math.abs(m.closing) / span) * 100;
  return (
    <tr
      onClick={() => onPick(m.month)}
      className={cn(
        "hover:bg-yuzey-2/60 cursor-pointer border-b border-b-(--cizgi)/60",
        m.current && "bg-pirinc/8",
      )}
      data-testid="ahead-row"
      data-negative={negative || undefined}
    >
      <th scope="row" className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPick(m.month);
          }}
          className={cn("cursor-pointer focus-visible:outline-2", m.current && "text-pirinc")}
          aria-label={t.ledger.openMonth(label)}
        >
          {label}
        </button>
        {m.current && <span className="text-soluk ml-2 text-xs font-normal">{a.soFar}</span>}
      </th>
      <td className="px-3 py-2.5 text-right whitespace-nowrap">
        {m.income ? moneyShort(m.income) : <span className="text-soluk-2">–</span>}
      </td>
      <td className="px-3 py-2.5 text-right whitespace-nowrap">
        {m.expense ? moneyShort(-m.expense) : <span className="text-soluk-2">–</span>}
      </td>
      <td
        className={cn(
          "px-3 py-2.5 text-right font-semibold whitespace-nowrap",
          m.net < 0 ? "text-muhur-acik" : m.net > 0 && "text-yosun",
        )}
      >
        {signed(m.net)}
      </td>
      <td className="px-3 py-2.5 text-right whitespace-nowrap">
        <span className={cn("font-bold", negative && "text-muhur-acik")}>{money(m.closing)}</span>
        {dip && (
          <span
            className="text-muhur-acik block text-[11.5px] font-semibold"
            data-testid="ahead-dip"
          >
            {a.dip(dayMonthShort(m.low.date), moneyShort(m.low.balance))}
          </span>
        )}
      </td>
      <td className="py-2.5 pr-3 pl-1" aria-hidden>
        <span className="relative block h-2.5">
          <span
            className="absolute inset-y-[-3px] w-px bg-(--cizgi)"
            style={{ left: `${zero}%` }}
          />
          <span
            className={cn(
              "absolute inset-y-0 rounded-[3px]",
              negative ? "bg-muhur" : "bg-pirinc/70",
            )}
            style={
              negative
                ? { right: `${100 - zero}%`, width: `${width}%` }
                : { left: `${zero}%`, width: `${width}%` }
            }
          />
        </span>
      </td>
    </tr>
  );
}

function signed(v: Kurus): string {
  return v > 0 ? `+${moneyShort(v)}` : moneyShort(v);
}

/** "15 Ara – 14 Oca"; yıl, dönem bu yıldan başka bir yılda bitiyorsa sona eklenir. */
function periodLabel(m: AheadMonth, refYear: string): string {
  const year = m.end.slice(0, 4);
  return `${dayMonthShort(m.start)} – ${dayMonthShort(m.end)}${year === refYear ? "" : ` ${year}`}`;
}
