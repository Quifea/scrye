/**
 * Almanak: ana ekran. Tek cümlelik özet, ufuk çizgisi (30/60/90 gün), ay takvimi (her günde
 * kalemler ve gün sonu bakiyesi, eksi günler mühür kırmızısı), altında üç özet kartı ve sağda
 * önümüzdeki günler. Ay değişince takvim geçiş yönüne doğru kayar.
 */
import { useMemo, useState, type KeyboardEvent } from "react";
import NumberFlow from "@number-flow/react";
import { Popover } from "@base-ui/react/popover";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, type Forecast, type ForecastEvent, type IsoDate, type Kurus } from "@/core";
import type { ScryeData } from "@/storage";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { localeOf } from "@/i18n";
import { useLang, useT } from "@/i18n/react";
import {
  buildForecast,
  dayMonth,
  dayMonthWeekday,
  money,
  moneyBare,
  moneyShort,
  monthCells,
  monthName,
  monthTitle,
  shiftMonth,
  weekdayName,
  type Scenario,
  amountsHidden,
  HIDDEN_AMOUNT,
} from "./model";
import { DashCards } from "./DashCards";
import { monthPhrase } from "./dashboard";
import { Horizon } from "./Horizon";
import { PAGE_PAD, PageHead } from "./PageHead";
import { ScenarioBar, scenarioSentence } from "./Scenario";
import { Upcoming } from "./Upcoming";
import { forecastIsEmpty } from "./firstRun";
import { AlmanacEmpty } from "./EmptyStates";
import { txLabel } from "./day";
import { createDayHandle, DayPanel } from "./DayPanel";

interface Props {
  data: ScryeData;
  today: IsoDate;
  balance: Kurus;
  forecast: Forecast;
  month: string;
  setMonth: (ym: string) => void;
  onPay: (events: ForecastEvent[]) => void;
  onEditPay: (event: ForecastEvent) => void;
  /** Ayarlar > Özellikler'den açılır; kapalıyken "Ya bunu alırsam?" görünmez. */
  scenarioEnabled: boolean;
  /** Tahmin boşken "Düzenli'ye ekle" yönlendirmesi için sayfa geçişi. */
  onGoItems?: () => void;
  /** Gün panelindeki "Bu güne ekle": o tarihle yeni işlem penceresi. */
  onAddOnDay?: (date: IsoDate) => void;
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

/** Takvimde ok tuşlarının kaydırdığı gün sayısı. */
const ARROW_STEP: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

export function Almanac({
  data,
  today,
  balance,
  forecast,
  month,
  setMonth,
  onPay,
  onEditPay,
  scenarioEnabled,
  onGoItems,
  onAddOnDay,
}: Props) {
  const t = useT();
  const lang = useLang();
  const byDate = useMemo(() => new Map(forecast.days.map((d) => [d.date, d])), [forecast]);
  const [scenario, setScenario] = useState<Scenario | null>(null);
  // Senaryo Ayarlar'dan kapatılınca eski çizgi ve cümle kalmasın.
  if (!scenarioEnabled && scenario !== null) setScenario(null);
  const alt = useMemo(
    () => (scenario ? buildForecast(data, today, forecast.days.length, scenario) : null),
    // `forecast` dil değişince de yenilenir; senaryo çizgisi onunla birlikte yeniden kurulur.
    [data, today, scenario, forecast],
  );
  const pastByDate = useMemo(() => {
    const map = new Map<IsoDate, { name: string; amount: Kurus }[]>();
    for (const t of data.transactions) {
      if (t.date >= today) continue;
      const list = map.get(t.date) ?? [];
      list.push({ name: txLabel(t, data), amount: t.kind === "income" ? t.amount : -t.amount });
      map.set(t.date, list);
    }
    return map;
    // Dil değişince adsız işlemlerin etiketi ("Harcama") de değişsin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, today, lang]);

  const cells = monthCells(month);
  const thisMonth = today.slice(0, 7);
  const neg = forecast.firstNegativeDay;
  const monthNeg = forecast.days.find((d) => d.date.startsWith(month) && d.closing < 0);
  const monthClose = forecast.months.find((m) => m.month === month);
  // Kalem yokken tahmin düz bir çizgidir: cümle, ufuk ve kartlar yerine tek yönlendirme.
  const empty = forecastIsEmpty(forecast);
  // Takvim kayma yönü: önceki aya göre (prop değişince durumu ayarlama kalıbı).
  const [shownMonth, setShownMonth] = useState(month);
  const [slideFrom, setSlideFrom] = useState<string | null>(null);
  if (month !== shownMonth) {
    setShownMonth(month);
    setSlideFrom(month > shownMonth ? "28px" : "-28px");
  }
  // Gün paneli: her hücre aynı pencerenin tetikleyicisi, yükü günün tarihi.
  const [dayHandle] = useState(createDayHandle);
  // Takvim tek sekme durağıdır (gezinen sekme sırası): ok tuşları günler arasında gezdirir.
  const [focusDate, setFocusDate] = useState<IsoDate | null>(null);
  const tabDate =
    focusDate && cells.some((c) => c.date === focusDate)
      ? focusDate
      : today.startsWith(month)
        ? today
        : `${month}-01`;
  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = ARROW_STEP[e.key];
    const from = (e.target as HTMLElement).closest<HTMLElement>("[data-date]")?.dataset.date;
    if (step === undefined || !from) return;
    const next = addDays(from, step);
    const cell = e.currentTarget.querySelector<HTMLElement>(`[data-date="${next}"] button`);
    if (!cell) return;
    e.preventDefault();
    setFocusDate(next);
    cell.focus();
  };

  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_300px] gap-8 max-[1000px]:grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-10",
        PAGE_PAD,
        empty && "grid-cols-1 xl:grid-cols-1",
      )}
    >
      {/* Kapsayıcı: alttaki özet kartları pencereye değil bu sütunun genişliğine göre dizilir. */}
      <div className="@container min-w-0">
        <PageHead
          title={monthTitle(month)}
          titleTestId="month-title"
          className="mb-3"
          lead={
            <>
              <div className="flex gap-1">
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={t.common.prevMonth}
                  onClick={() => setMonth(shiftMonth(month, -1))}
                >
                  <ChevronLeft />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={t.common.nextMonth}
                  onClick={() => setMonth(shiftMonth(month, 1))}
                >
                  <ChevronRight />
                </Button>
              </div>
              {month !== thisMonth && (
                <Button variant="ghost" onClick={() => setMonth(thisMonth)}>
                  {t.almanac.backToThisMonth}
                </Button>
              )}
            </>
          }
        />

        {empty ? (
          <AlmanacEmpty balance={balance} onGoItems={onGoItems} />
        ) : (
          <>
            <p
              className="font-display mb-5 max-w-[60ch] text-[21px] leading-snug font-medium italic"
              data-testid="prophecy"
            >
              {t.almanac.have}{" "}
              {amountsHidden() ? (
                <span>{HIDDEN_AMOUNT}</span>
              ) : (
                <NumberFlow
                  value={balance / 100}
                  locales={localeOf(lang)}
                  format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
                  prefix={lang === "en" ? "₺" : undefined}
                  suffix={lang === "en" ? undefined : " ₺"}
                  className={cn(balance < 0 && "text-muhur-acik")}
                />
              )}
              {lang === "en" ? "" : " "}
              {t.almanac.haveEnd}{" "}
              {monthNeg ? (
                <>
                  {t.almanac.negBefore(monthPhrase(month, today))}
                  <span className="text-muhur-acik not-italic">{dayMonth(monthNeg.date)}</span>
                  {t.almanac.negAfter}
                </>
              ) : month >= thisMonth && monthClose ? (
                <>{t.almanac.noNeg(monthPhrase(month, today))}</>
              ) : null}
              {monthClose && month >= thisMonth && (
                <>
                  {t.almanac.closing(monthName(Number(month.slice(5, 7))))}
                  <span className={cn(monthClose.closing < 0 && "text-muhur-acik not-italic")}>
                    {money(monthClose.closing)}
                  </span>
                  .
                </>
              )}
            </p>

            <Horizon
              forecast={forecast}
              month={month}
              setMonth={setMonth}
              compare={alt}
              compareText={alt ? (n) => scenarioSentence(forecast, alt, n) : undefined}
              scenario={
                scenarioEnabled ? (
                  <ScenarioBar data={data} today={today} onChange={setScenario} />
                ) : undefined
              }
            />
          </>
        )}

        <div
          key={month}
          className={cn(
            "grid grid-cols-[repeat(7,minmax(0,1fr))] border-t border-l",
            slideFrom !== null && "cal-slide",
          )}
          style={{ "--slide-from": slideFrom ?? "0px" } as React.CSSProperties}
          role="grid"
          aria-label={t.almanac.calendarLabel(monthTitle(month))}
          data-testid="calendar"
          onKeyDown={onGridKey}
        >
          {([1, 2, 3, 4, 5, 6, 7] as const).map((w) => (
            <div
              key={w}
              role="columnheader"
              className="text-soluk border-r border-b px-2.5 py-1.5 text-sm"
            >
              {weekdayName(w, "short")}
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
                data-date={date}
                className={cn(
                  "relative flex min-h-[92px] border-r border-b",
                  !inMonth && "cell-out",
                  negative && inMonth && "cell-neg",
                  isToday && "shadow-[inset_0_0_0_2px_var(--pirinc)]",
                )}
              >
                <Popover.Trigger
                  handle={dayHandle}
                  payload={date}
                  id={`gun-${date}`}
                  tabIndex={date === tabDate ? 0 : -1}
                  onFocus={() => setFocusDate(date)}
                  aria-label={t.gun.cellLabel(dayMonthWeekday(date))}
                  className={cn(
                    "relative flex w-full min-w-0 cursor-pointer flex-col gap-0.5 px-2.5 pt-1.5 pb-2 text-left",
                    "hover:bg-accent/40 data-popup-open:bg-accent/60 focus-visible:-outline-offset-2",
                  )}
                  data-testid="day-cell"
                >
                  <span
                    className={cn(
                      "font-display text-[17px] font-medium",
                      (!inMonth || date < today) && "opacity-55",
                    )}
                  >
                    {Number(date.slice(8))}
                    {isToday && (
                      <span className="text-pirinc ml-1.5 font-sans text-[13px]">
                        {t.almanac.today}
                      </span>
                    )}
                  </span>
                  {date === neg && <span className="seal" aria-label={t.almanac.firstNegative} />}
                  {inMonth &&
                    events.slice(0, 3).map((e) => (
                      <span
                        key={e.name + e.amount}
                        className={cn(
                          "flex min-w-0 gap-1 text-[12.5px] leading-tight",
                          e.amount > 0
                            ? "text-yosun"
                            : Math.abs(e.amount) >= 500_000
                              ? "text-foreground"
                              : "text-soluk",
                          date < today && "opacity-55",
                        )}
                        title={`${e.name}${e.count > 1 ? ` ×${e.count}` : ""} ${money(e.amount, { signed: true })}`}
                      >
                        {/* Ad kısalır, tutar her zaman okunur kalır (tam hali title'da). */}
                        <span className="min-w-0 truncate">
                          {e.name}
                          {e.count > 1 && ` ×${e.count}`}
                        </span>
                        <span className="shrink-0 whitespace-nowrap">
                          {e.amount > 0 ? "+" : "−"}
                          {moneyBare(e.amount)}
                        </span>
                      </span>
                    ))}
                  {inMonth && events.length > 3 && (
                    <span className="text-soluk text-[12px]">
                      {t.almanac.moreItems(events.length - 3)}
                    </span>
                  )}
                  {inMonth && day && !empty && (
                    <span
                      className={cn(
                        "mt-auto text-right text-sm whitespace-nowrap",
                        negative ? "text-muhur-acik font-medium" : "text-soluk",
                      )}
                    >
                      {moneyShort(day.closing)}
                    </span>
                  )}
                </Popover.Trigger>
              </div>
            );
          })}
        </div>

        {!empty && <DashCards data={data} forecast={forecast} month={month} today={today} />}
      </div>

      {!empty && <Upcoming data={data} forecast={forecast} onPay={onPay} onEditPay={onEditPay} />}

      <DayPanel
        handle={dayHandle}
        data={data}
        forecast={forecast}
        today={today}
        onAdd={onAddOnDay}
      />
    </div>
  );
}
