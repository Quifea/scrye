/**
 * Almanak: ana ekran. Ay takvimi (her günde kalemler ve gün sonu bakiyesi, eksi günler mühür
 * kırmızısı), tek cümlelik özet ve sağda önümüzdeki günler.
 */
import { useMemo } from "react";
import NumberFlow from "@number-flow/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { sumMoney, type Forecast, type ForecastEvent, type IsoDate, type Kurus } from "@/core";
import type { ScryeData, Transaction } from "@/storage";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  dayMonth,
  dayMonthWeekday,
  money,
  moneyShort,
  monthCells,
  monthTitle,
  shiftMonth,
  WEEKDAYS,
} from "./model";
import { Upcoming } from "./Upcoming";

interface Props {
  data: ScryeData;
  today: IsoDate;
  balance: Kurus;
  forecast: Forecast;
  month: string;
  setMonth: (ym: string) => void;
  onPay: (events: ForecastEvent[]) => void;
  onEditPay: (event: ForecastEvent) => void;
}

interface CellEvent {
  name: string;
  amount: Kurus;
  count: number;
}

/** Aynı adlı kalemleri birleştirir: "Spor salonu ×3". */
function groupEvents(list: { name: string; amount: Kurus }[]): CellEvent[] {
  const map = new Map<string, CellEvent>();
  for (const e of list) {
    const key = `${e.name}|${Math.sign(e.amount)}`;
    const prev = map.get(key);
    if (prev) {
      prev.amount += e.amount;
      prev.count += 1;
    } else map.set(key, { ...e, count: 1 });
  }
  return [...map.values()];
}

function txLabel(t: Transaction, data: ScryeData): string {
  if (t.itemId) return data.items.find((i) => i.id === t.itemId)?.name ?? t.category ?? "Ödeme";
  return t.note || t.category || (t.kind === "income" ? "Gelir" : "Harcama");
}

export function Almanac({
  data,
  today,
  balance,
  forecast,
  month,
  setMonth,
  onPay,
  onEditPay,
}: Props) {
  const byDate = useMemo(() => new Map(forecast.days.map((d) => [d.date, d])), [forecast]);
  const pastByDate = useMemo(() => {
    const map = new Map<IsoDate, { name: string; amount: Kurus }[]>();
    for (const t of data.transactions) {
      if (t.date >= today) continue;
      const list = map.get(t.date) ?? [];
      list.push({ name: txLabel(t, data), amount: t.kind === "income" ? t.amount : -t.amount });
      map.set(t.date, list);
    }
    return map;
  }, [data, today]);

  const cells = monthCells(month);
  const thisMonth = today.slice(0, 7);
  const summary = monthSummary(data, forecast, month, today);
  const neg = forecast.firstNegativeDay;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_300px] gap-8 px-8 pt-7 pb-10 max-[1000px]:grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-10">
      <main>
        <div className="flex items-baseline gap-4">
          <h1
            className="font-display text-[52px] leading-none font-medium"
            data-testid="month-title"
          >
            {monthTitle(month)}
          </h1>
          <div className="flex gap-1">
            <Button
              variant="outline"
              size="icon"
              aria-label="Önceki ay"
              onClick={() => setMonth(shiftMonth(month, -1))}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Sonraki ay"
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              <ChevronRight />
            </Button>
          </div>
          {month !== thisMonth && (
            <Button variant="ghost" onClick={() => setMonth(thisMonth)}>
              Bu aya dön
            </Button>
          )}
        </div>

        <p
          className="font-display mt-3.5 mb-5 max-w-[60ch] text-[21px] leading-snug font-medium italic"
          data-testid="prophecy"
        >
          Elinde{" "}
          <NumberFlow
            value={balance / 100}
            locales="tr-TR"
            format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
            suffix=" ₺"
            className={cn(balance < 0 && "text-muhur-acik")}
          />{" "}
          var.{" "}
          {neg ? (
            <>
              <span className="text-muhur-acik not-italic">{dayMonth(neg)}</span> günü eksiye
              düşüyorsun
              {forecast.lowest.balance < 0 && (
                <>
                  , en dip nokta {dayMonth(forecast.lowest.date)}: {money(forecast.lowest.balance)}
                </>
              )}
              .
            </>
          ) : (
            <>Önümüzdeki {forecast.days.length} günde eksiye düşmüyorsun.</>
          )}
        </p>

        <div
          className="grid grid-cols-[repeat(7,minmax(0,1fr))] border-t border-l"
          role="grid"
          aria-label={`${monthTitle(month)} günlük bakiye`}
          data-testid="calendar"
        >
          {([1, 2, 3, 4, 5, 6, 7] as const).map((w) => (
            <div
              key={w}
              role="columnheader"
              className="text-soluk border-r border-b px-2.5 py-1.5 text-sm"
            >
              {WEEKDAYS[w].short}
            </div>
          ))}
          {cells.map(({ date, inMonth }) => {
            const day = byDate.get(date);
            const isToday = date === today;
            const events = groupEvents(
              date < today
                ? (pastByDate.get(date) ?? [])
                : (day?.events ?? []).map((e) => ({ name: e.name, amount: e.amount })),
            );
            const negative = day !== undefined && day.closing < 0;
            return (
              <div
                key={date}
                role="gridcell"
                aria-label={dayMonthWeekday(date)}
                data-date={date}
                className={cn(
                  "relative flex min-h-[92px] flex-col gap-0.5 border-r border-b px-2.5 pt-1.5 pb-2",
                  !inMonth && "cell-out",
                  negative && inMonth && "cell-neg",
                  isToday && "shadow-[inset_0_0_0_2px_var(--pirinc)]",
                )}
              >
                <span
                  className={cn(
                    "font-display text-[17px] font-medium",
                    (!inMonth || date < today) && "opacity-55",
                  )}
                >
                  {Number(date.slice(8))}
                  {isToday && (
                    <span className="text-pirinc ml-1.5 font-sans text-[13px]">bugün</span>
                  )}
                </span>
                {date === neg && <span className="seal" aria-label="İlk eksi gün" />}
                {inMonth &&
                  events.slice(0, 3).map((e) => (
                    <span
                      key={e.name + e.amount}
                      className={cn(
                        "truncate text-[12.5px] leading-tight",
                        e.amount > 0
                          ? "text-yosun"
                          : Math.abs(e.amount) >= 500_000
                            ? "text-foreground"
                            : "text-soluk",
                        date < today && "opacity-55",
                      )}
                      title={`${e.name}${e.count > 1 ? ` ×${e.count}` : ""} ${money(e.amount, { signed: true })}`}
                    >
                      {e.name}
                      {e.count > 1 && ` ×${e.count}`} {e.amount > 0 ? "+" : "−"}
                      {moneyShort(Math.abs(e.amount)).replace(" ₺", "")}
                    </span>
                  ))}
                {inMonth && events.length > 3 && (
                  <span className="text-soluk text-[12px]">+{events.length - 3} kalem daha</span>
                )}
                {inMonth && day && (
                  <span
                    className={cn(
                      "mt-auto text-right text-sm",
                      negative ? "text-muhur-acik font-medium" : "text-soluk",
                    )}
                  >
                    {moneyShort(day.closing)}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {summary && (
          <dl className="mt-5 flex flex-wrap gap-x-9 gap-y-3 pt-3" data-testid="month-summary">
            <Stat label="Gelir" value={money(summary.income)} />
            <Stat label="Planlı gider" value={money(summary.expense)} />
            <Stat
              label={summary.variableIsBudget ? "Değişken bütçe" : "Değişken harcama"}
              value={money(summary.variable)}
            />
            {summary.closing !== null && (
              <Stat label="Ay sonu" value={money(summary.closing)} negative={summary.closing < 0} />
            )}
          </dl>
        )}
      </main>

      <Upcoming data={data} forecast={forecast} onPay={onPay} onEditPay={onEditPay} />
    </div>
  );
}

function Stat({ label, value, negative }: { label: string; value: string; negative?: boolean }) {
  return (
    <div>
      <dt className="text-soluk text-sm">{label}</dt>
      <dd className={cn("font-display text-2xl font-medium", negative && "text-muhur-acik")}>
        {value}
      </dd>
    </div>
  );
}

interface Summary {
  income: Kurus;
  expense: Kurus;
  variable: Kurus;
  variableIsBudget: boolean;
  closing: Kurus | null;
}

/** Gösterilen ayın özeti: geçmiş günler gerçekleşen işlemlerden, bugün ve sonrası tahminden. */
function monthSummary(
  data: ScryeData,
  forecast: Forecast,
  month: string,
  today: IsoDate,
): Summary | null {
  const past = data.transactions.filter((t) => t.date.startsWith(month) && t.date < today);
  const fm = forecast.months.find((m) => m.month === month);
  if (!fm && past.length === 0) return null;
  const income = sumMoney([
    ...past.filter((t) => t.kind === "income").map((t) => t.amount),
    fm?.income ?? 0,
  ]);
  const expense = sumMoney([
    ...past.filter((t) => t.kind === "expense" && t.itemId).map((t) => t.amount),
    -(fm?.expense ?? 0),
  ]);
  const variable = sumMoney([
    ...past.filter((t) => t.kind === "expense" && !t.itemId).map((t) => t.amount),
    -(fm?.variable ?? 0),
  ]);
  return {
    income,
    expense,
    variable,
    variableIsBudget: fm !== undefined,
    closing: fm?.closing ?? null,
  };
}
