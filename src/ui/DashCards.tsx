/**
 * Takvimin altındaki üç kart: açık ayın planlanan/gerçekleşen özeti, sonraki ayın tahmini
 * (devreden + gelir − kesin giderler − tahmini harcama = ay sonu) ve kategori dağılımı. Düz sayı listesi; çubuk yalnız "ne kadarı
 * ödendi" ve "bütçeden ne kadar harcandı" için.
 */
import NumberFlow from "@number-flow/react";
import type { Forecast, IsoDate, Kurus } from "@/core";
import type { ScryeData } from "@/storage";
import { cn } from "@/lib/utils";
import {
  categoryBreakdown,
  monthEstimate,
  monthPlanActual,
  monthTense,
  planActualNotes,
} from "./dashboard";
import { localeOf } from "@/i18n";
import { useLang, useT } from "@/i18n/react";
import { amountsHidden, HIDDEN_AMOUNT, moneyShort, monthName as nameOf, shiftMonth } from "./model";

interface Props {
  data: ScryeData;
  forecast: Forecast;
  month: string;
  today: IsoDate;
}

const monthName = (ym: string) => nameOf(Number(ym.slice(5, 7)));

export function DashCards({ data, forecast, month, today }: Props) {
  const t = useT();
  const d = t.dash;
  const e = t.estimate;
  const now = monthPlanActual(data, forecast, month, today);
  const nextYm = shiftMonth(month, 1);
  const next = monthEstimate(data, forecast, nextYm, today);
  const cats = categoryBreakdown(data, forecast, month, today);
  const catTotal = cats.reduce((s, c) => s + c.paid + c.planned, 0);
  const catMax = Math.max(1, ...cats.map((c) => c.paid + c.planned));
  // Geçmiş ay gerçekleşen, gelecek ay planlanan dille anlatılır.
  const tense = monthTense(month, today);
  const past = tense === "past";
  const notes = planActualNotes(now, tense);
  // Sonraki ay da geçmişteyse tahmin değil, o ayın kaydı gösterilir.
  const nextPast = monthTense(nextYm, today) === "past";
  const nextSpent = nextPast ? monthPlanActual(data, forecast, nextYm, today).variable.spent : 0;

  const income = Math.max(now.income.planned, now.income.actual);

  const sourceNote =
    next.variableSource === "average"
      ? d.sourceAverage(next.averageMonths)
      : next.variableSource === "budget"
        ? d.sourceBudget
        : d.sourceNone;

  return (
    <div
      className="mt-7 grid grid-cols-3 gap-8 border-t pt-5 @max-[45rem]:grid-cols-1"
      data-testid="month-summary"
    >
      <section aria-label={d.summaryOf(monthName(month))}>
        <h3 className="font-display mb-2 text-xl font-medium">{monthName(month)}</h3>
        <Row label={d.income} value={moneyShort(income)} note={notes.income} />
        <Row label={d.expenses} value={moneyShort(now.expense.planned)} note={notes.expense} />
        {now.expense.planned > 0 && tense !== "future" && (
          <Meter value={now.expense.paid} max={now.expense.planned} />
        )}
        <Row
          label={d.spending}
          value={
            <>
              {moneyShort(now.variable.spent)}
              {now.variable.budget > 0 && (
                <span className="text-soluk font-sans text-sm">
                  {" "}
                  / {moneyShort(now.variable.budget)}
                </span>
              )}
            </>
          }
          note={
            tense === "future"
              ? d.noSpendingYet
              : now.variable.budget > 0
                ? d.budgetSpent
                : d.unlinked
          }
        />
        {now.variable.budget > 0 && tense !== "future" && (
          <Meter value={now.variable.spent} max={now.variable.budget} />
        )}
        <Total label={d.monthEnd} value={now.closing} empty={past ? d.pastMonth : d.outOfRange} />
      </section>

      <section
        aria-label={nextPast ? d.summaryOf(monthName(nextYm)) : d.estimateOf(monthName(nextYm))}
      >
        <h3 className="font-display mb-2 text-xl font-medium">
          {d.nextTitle(monthName(nextYm), nextPast)}
        </h3>
        {next.opening !== null && (
          <Row
            label={e.opening}
            value={moneyShort(next.opening)}
            note={
              monthTense(nextYm, today) === "current"
                ? e.openingToday
                : e.openingFrom(monthName(shiftMonth(nextYm, -1)))
            }
          />
        )}
        <Row
          label={d.income}
          value={moneyShort(next.income)}
          note={
            next.opening !== null && next.prepaid.income > 0
              ? e.prepaidIncome(moneyShort(next.prepaid.income))
              : d.fromItems
          }
        />
        <Row
          label={d.fixedExpenses}
          value={moneyShort(next.fixedExpense)}
          note={
            next.opening === null
              ? d.fromItems
              : next.prepaid.expense > 0
                ? e.prepaidExpense(moneyShort(next.prepaid.expense))
                : e.expenseNote
          }
        />
        {nextPast ? (
          <Row label={d.spending} value={moneyShort(nextSpent)} note={d.unlinked} />
        ) : (
          <Row
            label={d.estimatedSpending}
            value={`~${moneyShort(next.variableShare)}`}
            note={next.variableShare !== next.variable ? e.variableLeft(sourceNote) : sourceNote}
          />
        )}
        <Total
          label={d.endOf(monthName(nextYm))}
          value={next.closing}
          empty={nextPast ? d.pastMonth : d.outOfRange}
        />
      </section>

      <section aria-label={d.categories}>
        <h3 className="font-display mb-0.5 text-xl font-medium">{d.where}</h3>
        <p className="text-soluk mb-2 text-sm">
          {catTotal > 0
            ? d.catTotal(monthName(month), moneyShort(catTotal))
            : d.catNone(monthName(month))}
        </p>
        {cats.map((c) => (
          <div
            key={c.category}
            className="grid grid-cols-[84px_1fr_auto] items-center gap-3 py-1 text-[15px]"
            title={d.catTitle(c.category, moneyShort(c.paid), moneyShort(c.planned))}
          >
            <span className="truncate">{c.category}</span>
            <Meter value={c.paid + c.planned} max={catMax} thick />
            <b className="min-w-[72px] text-right font-medium">{moneyShort(c.paid + c.planned)}</b>
          </div>
        ))}
      </section>
    </div>
  );
}

function Row({ label, value, note }: { label: string; value: React.ReactNode; note?: string }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 pt-1.5">
      <span className="text-soluk text-[15px]">{label}</span>
      <b className="font-display text-right text-[19px] font-medium">{value}</b>
      {note && <small className="text-soluk col-span-2 text-[13px] leading-tight">{note}</small>}
    </div>
  );
}

function Meter({ value, max, thick }: { value: Kurus; max: Kurus; thick?: boolean }) {
  const pct = Math.min(100, Math.max(1, (value / max) * 100));
  return (
    <div className={cn("meter", thick ? "my-0 h-2" : "mt-1.5 mb-1 h-1.5")}>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

function Total({ label, value, empty }: { label: string; value: Kurus | null; empty: string }) {
  const lang = useLang();
  return (
    <div className="mt-2.5 grid grid-cols-[1fr_auto] items-baseline gap-x-3 border-t pt-2">
      <span className="text-base">{label}</span>
      {value === null ? (
        <span className="text-soluk text-sm">{empty}</span>
      ) : amountsHidden() ? (
        <span className="font-display text-right text-2xl font-medium">{HIDDEN_AMOUNT}</span>
      ) : (
        <NumberFlow
          value={Math.abs(value) / 100}
          locales={localeOf(lang)}
          format={{ maximumFractionDigits: 0 }}
          prefix={`${value < 0 ? "−" : ""}${lang === "en" ? "₺" : ""}`}
          suffix={lang === "en" ? undefined : " ₺"}
          className={cn(
            "font-display text-right text-2xl font-medium",
            value < 0 && "text-muhur-acik",
          )}
        />
      )}
    </div>
  );
}
