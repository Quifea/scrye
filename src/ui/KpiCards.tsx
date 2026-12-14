/**
 * Defter'in üst kart sırası: bakiye (vurgulu kart), gelir, gider, harcanan/gelir oranı. Sayılar
 * `ledgerKpis.ts`'den; bu dosya yalnız yazar.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/react";
import type { BalanceKpi, MonthKpis } from "./ledgerKpis";
import { money } from "./model";
import { CARD } from "./ledgerUi";

function Pill({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-[11.5px] font-bold", className)}>
      {children}
    </span>
  );
}

function Kpi({
  label,
  pill,
  value,
  sub,
  hero,
  children,
  testId,
}: {
  label: string;
  pill?: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  hero?: boolean;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <div
      className={cn(
        CARD,
        "min-w-0 px-5 py-[18px]",
        hero && "border-transparent bg-(image:--hero) text-(--hero-yazi)",
      )}
      data-testid={testId}
    >
      <div
        className={cn(
          "flex min-h-6 items-center justify-between gap-2 text-[13px] font-semibold",
          hero ? "opacity-80" : "text-soluk",
        )}
      >
        <span className="truncate">{label}</span>
        {pill}
      </div>
      <div
        className={cn(
          "mt-2.5 truncate text-[27px] leading-tight font-bold tracking-[-0.02em]",
          hero && "in-data-[theme=gece]:text-pirinc",
        )}
      >
        {value}
      </div>
      {children}
      {sub !== undefined && (
        <div className={cn("mt-1 truncate text-[12.5px]", hero ? "opacity-80" : "text-soluk")}>
          {sub}
        </div>
      )}
    </div>
  );
}

export function LedgerKpis({
  kpis,
  balance,
  accountCount,
}: {
  kpis: MonthKpis;
  balance: BalanceKpi;
  accountCount: number;
}) {
  const t = useT();
  const d = t.defter2;
  const { tense } = kpis;
  const statePill = (kind: "income" | "expense") =>
    tense === "past" ? (
      <Pill className="bg-yuzey-2 text-soluk">{d.closedPill}</Pill>
    ) : tense === "future" ? (
      <Pill className="bg-uyari/15 text-uyari">{d.plannedPill}</Pill>
    ) : kind === "income" ? (
      <Pill className="bg-yosun/15 text-yosun">+ {d.thisMonth}</Pill>
    ) : (
      <Pill className="bg-muhur-acik/15 text-muhur-acik">− {d.thisMonth}</Pill>
    );

  const incomeSub =
    tense === "future"
      ? d.plannedIncome
      : kpis.incomeRest > 0
        ? tense === "past"
          ? d.incomeUnpaid(money(kpis.incomeRest))
          : d.incomeLeft(money(kpis.incomeRest))
        : tense === "past"
          ? d.allIn
          : d.incomeNoneLeft;
  const expenseSub =
    tense === "future"
      ? d.plannedExpense
      : kpis.expenseRest > 0
        ? tense === "past"
          ? d.expenseUnpaid(money(kpis.expenseRest))
          : d.expenseLeft(money(kpis.expenseRest))
        : tense === "past"
          ? d.allIn
          : d.expenseNoneLeft;

  const balanceLabel =
    tense === "current" ? d.balanceNow : tense === "past" ? d.balanceClosed : d.balanceFuture;
  const subLabel =
    tense === "current" ? d.monthEndForecast : tense === "future" ? d.openingForecast : d.opening;
  const ratio = kpis.ratio;

  return (
    <section
      aria-label={d.kpis}
      className="mb-4 grid grid-cols-[1.25fr_1fr_1fr_1fr] gap-4 max-lg:grid-cols-2"
      data-testid="ledger-kpis"
    >
      <Kpi
        hero
        label={balanceLabel}
        pill={
          accountCount > 0 ? (
            <Pill className="bg-(--hero-yazi)/15">{d.accounts(accountCount)}</Pill>
          ) : undefined
        }
        value={balance.main === null ? "–" : money(balance.main)}
        sub={
          balance.sub === null ? (
            tense === "past" ? (
              d.beforeOpening
            ) : (
              d.outOfRange
            )
          ) : (
            <>
              {subLabel} <b className="font-bold">{money(balance.sub)}</b>
            </>
          )
        }
        testId="kpi-balance"
      />
      <Kpi
        label={d.income}
        pill={statePill("income")}
        value={money(kpis.income, { signed: true })}
        sub={incomeSub}
        testId="kpi-income"
      />
      <Kpi
        label={d.expense}
        pill={statePill("expense")}
        value={money(-kpis.expense)}
        sub={expenseSub}
        testId="kpi-expense"
      />
      <Kpi
        label={tense === "future" ? d.ratioPlanned : d.ratio}
        value={ratio === null ? "–" : d.percent(ratio)}
        sub={
          ratio === null
            ? d.ratioNone
            : ratio > 100
              ? d.ratioOver
              : d.netLine(money(kpis.net, { signed: true }))
        }
        testId="kpi-ratio"
      >
        <div
          className="bg-yuzey-2 mt-3 h-1.5 overflow-hidden rounded-full"
          role="presentation"
          aria-hidden
        >
          <i
            className={cn(
              "block h-full rounded-full transition-[width] duration-500",
              ratio !== null && ratio > 100 ? "bg-muhur" : "bg-muhur-acik",
            )}
            style={{ width: `${Math.min(100, ratio ?? 0)}%` }}
          />
        </div>
      </Kpi>
    </section>
  );
}
