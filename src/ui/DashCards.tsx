/**
 * Takvimin altındaki üç kart: açık ayın planlanan/gerçekleşen özeti, sonraki ayın tahmini
 * (devreden + gelir − kesin giderler − tahmini harcama = ay sonu) ve kategori dağılımı. Her
 * kartın başında büyük sayı (ay sonu), altında düz sayı listesi; çubuk yalnız "ne kadarı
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
    <div className="grid grid-cols-3 gap-4 @max-[52rem]:grid-cols-1" data-testid="month-summary">
      <Card label={d.summaryOf(monthName(month))} aria={d.summaryOf(monthName(month))}>
        <Total label={d.monthEnd} value={now.closing} empty={past ? d.pastMonth : d.outOfRange} />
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
                <span className="text-soluk font-medium"> / {moneyShort(now.variable.budget)}</span>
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
      </Card>

      <Card
        label={d.nextTitle(monthName(nextYm), nextPast)}
        aria={nextPast ? d.summaryOf(monthName(nextYm)) : d.estimateOf(monthName(nextYm))}
      >
        <Total
          label={d.endOf(monthName(nextYm))}
          value={next.closing}
          empty={nextPast ? d.pastMonth : d.outOfRange}
        />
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
      </Card>

      <Card label={d.where} aria={d.categories}>
        <p className="text-soluk -mt-1 mb-3 text-[13px]">
          {catTotal > 0
            ? d.catTotal(monthName(month), moneyShort(catTotal))
            : d.catNone(monthName(month))}
        </p>
        <div className="flex flex-col gap-2.5">
          {cats.map((c) => (
            <div
              key={c.category}
              className="text-[13.5px]"
              title={d.catTitle(c.category, moneyShort(c.paid), moneyShort(c.planned))}
            >
              <div className="mb-1 flex items-baseline justify-between gap-3">
                <span className="truncate font-medium">{c.category}</span>
                <b className="shrink-0 font-semibold">{moneyShort(c.paid + c.planned)}</b>
              </div>
              <Meter value={c.paid + c.planned} max={catMax} bare />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Card({
  label,
  aria,
  children,
}: {
  label: string;
  aria: string;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-card rounded-xl border p-5 shadow-(--golge)" aria-label={aria}>
      <h3 className="text-soluk mb-2 text-[13px] font-semibold">{label}</h3>
      {children}
    </section>
  );
}

function Row({ label, value, note }: { label: string; value: React.ReactNode; note?: string }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 pt-2">
      <span className="text-soluk text-[13.5px]">{label}</span>
      <b className="text-right text-[14.5px] font-semibold">{value}</b>
      {note && <small className="text-soluk-2 col-span-2 text-xs leading-tight">{note}</small>}
    </div>
  );
}

function Meter({ value, max, bare }: { value: Kurus; max: Kurus; bare?: boolean }) {
  const pct = Math.min(100, Math.max(1, (value / max) * 100));
  return (
    <div className={cn("meter h-1.5 rounded-full", !bare && "mt-1.5 mb-0.5")}>
      <i className="rounded-full" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Kartın büyük sayısı: ay sonu bakiyesi. */
function Total({ label, value, empty }: { label: string; value: Kurus | null; empty: string }) {
  const lang = useLang();
  return (
    <div className="mb-2 border-b pb-3">
      {value === null ? (
        <span className="text-soluk block text-[15px] font-semibold">{empty}</span>
      ) : amountsHidden() ? (
        <span className="block text-[27px] leading-tight font-bold">{HIDDEN_AMOUNT}</span>
      ) : (
        <NumberFlow
          value={Math.abs(value) / 100}
          locales={localeOf(lang)}
          format={{ maximumFractionDigits: 0 }}
          prefix={`${value < 0 ? "−" : ""}${lang === "en" ? "₺" : ""}`}
          suffix={lang === "en" ? undefined : " ₺"}
          className={cn(
            "block text-[27px] leading-tight font-bold tracking-[-0.02em]",
            value < 0 && "text-muhur-acik",
          )}
        />
      )}
      <span className="text-soluk text-[12.5px]">{label}</span>
    </div>
  );
}
