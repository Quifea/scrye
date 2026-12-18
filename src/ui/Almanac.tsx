/**
 * Takvim (Almanak): başlıkta ay, ‹ › ve tek cümlelik özet. Altında ay takvimi kartı (her günde
 * kalemler ve gün sonu bakiyesi, eksi günler hafif kırmızı, ilk eksi gün işaretli) ve sağda
 * önümüzdeki günler; sonra ufuk çizgisi (30/60/90 gün) ve üç özet kartı. Ay değişince takvim
 * geçiş yönüne doğru kayar.
 */
import { useMemo, useState, type KeyboardEvent } from "react";
import NumberFlow from "@number-flow/react";
import { Popover } from "@base-ui/react/popover";
import { addDays, type Forecast, type ForecastEvent, type IsoDate, type Kurus } from "@/core";
import type { ScryeConfig, ScryeData, Transaction } from "@/storage";
import type { Run } from "./useScrye";
import { RangeCalendars } from "./RangeCalendars";
import { belowBuffer } from "./buffer";
import { ReconcileDialog } from "./ReconcileDialog";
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
import { MonthStepper, PAGE_PAD } from "./PageHead";
import { ScenarioBar, scenarioSentence } from "./Scenario";
import { Upcoming } from "./Upcoming";
import { forecastIsEmpty } from "./firstRun";
import { AlmanacEmpty } from "./EmptyStates";
import { txLabel } from "./day";
import { createDayHandle, DayPanel } from "./DayPanel";
import { useRowMenu } from "./AppContextMenu";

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
  /** Gün panelinde işlem satırına tıklayınca düzenleme penceresi. */
  onEditTx?: (tx: Transaction) => void;
  /** Dönem takvimleri listesi `scrye.yaml`'a yazılır. */
  store: {
    saveConfig: (c: ScryeConfig) => Promise<void>;
    saveTransaction: (t: Transaction) => Promise<void>;
  };
  run: Run;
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
  onEditTx,
  store,
  run,
}: Props) {
  const t = useT();
  const lang = useLang();
  const menu = useRowMenu();
  const buffer = data.config.buffer;
  const [reconciling, setReconciling] = useState(false);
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

  const calendar = (
    <section
      className="bg-card min-w-0 rounded-xl border p-4 shadow-(--golge)"
      aria-label={t.almanac.calendarLabel(monthTitle(month))}
    >
      <div
        key={month}
        className={cn(
          "grid grid-cols-[repeat(7,minmax(0,1fr))] gap-1.5",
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
            className="text-soluk-2 px-2 pb-1 text-[11.5px] font-bold tracking-[0.06em] uppercase"
          >
            {weekdayName(w, "short")}
          </div>
        ))}
        {cells.map(({ date, inMonth }) => renderCell(date, inMonth, date === tabDate))}
      </div>
    </section>
  );

  /**
   * Bir gün hücresi; ay takvimi ve dönem takvimleri aynısını kullanır. `prefix` aynı günün iki
   * takvimde görünmesinde kimlik çakışmasın diye.
   */
  function renderCell(date: IsoDate, inMonth: boolean, tabbable: boolean, prefix = "gun") {
    const day = byDate.get(date);
    const isToday = date === today;
    const past = date < today;
    const events = groupEvents(
      past
        ? (pastByDate.get(date) ?? [])
        : (day?.events ?? []).map((e) => ({ name: e.name, amount: e.amount })),
    );
    const negative = day !== undefined && day.closing < 0 && inMonth;
    const under = !negative && day !== undefined && inMonth && belowBuffer(day.closing, buffer);
    const firstNeg = date === neg && inMonth;
    return (
      <div
        key={date}
        role="gridcell"
        data-date={date}
        className={cn("relative flex min-h-[92px]", !inMonth && "opacity-40")}
      >
        {/* Bugün, eksi gün ve seçili gün düğmenin kendisinde: zemin çerçeveyi örtmesin. */}
        <Popover.Trigger
          handle={dayHandle}
          payload={date}
          id={`${prefix}-${date}`}
          tabIndex={tabbable ? 0 : -1}
          onFocus={() => prefix === "gun" && setFocusDate(date)}
          aria-label={t.gun.cellLabel(dayMonthWeekday(date))}
          aria-current={isToday ? "date" : undefined}
          // Sağ tık: o güne gider ya da gelir ekle.
          onContextMenu={menu({ type: "day", date, title: dayMonthWeekday(date) })}
          className={cn(
            "relative flex w-full min-w-0 cursor-pointer flex-col gap-0.5 rounded-lg border px-2 pt-1.5 pb-1.5 text-left transition-colors focus-visible:-outline-offset-2",
            inMonth ? "border-cizgi/70" : "border-transparent",
            negative
              ? "bg-muhur/10 hover:bg-muhur/20 data-popup-open:bg-muhur/20"
              : "hover:bg-yuzey-2 data-popup-open:bg-yuzey-2",
            firstNeg && "border-muhur/70",
            isToday && "border-pirinc shadow-[inset_0_0_0_1px_var(--pirinc)]",
          )}
          data-testid="day-cell"
        >
          <span className="flex items-center gap-1.5 text-[13.5px] leading-5 font-semibold">
            <span className={cn((!inMonth || past) && "text-soluk-2")}>
              {Number(date.slice(8))}
            </span>
            {/* İlk eksi gün bugünse çerçeve bugünü zaten gösterir; yer etikete kalır. */}
            {isToday && !firstNeg && (
              <span className="text-pirinc text-[11px] font-bold">{t.almanac.today}</span>
            )}
          </span>
          {firstNeg && (
            <span
              className="bg-muhur/15 text-muhur-acik absolute top-1.5 right-1.5 rounded-full px-1.5 text-[10px] leading-4 font-bold"
              aria-label={t.almanac.firstNegative}
              title={t.almanac.firstNegative}
            >
              {t.takvim2.firstNegShort}
            </span>
          )}
          {inMonth &&
            events.slice(0, 3).map((e) => (
              <span
                key={e.name + e.amount}
                className={cn(
                  "flex min-w-0 gap-1 text-[11.5px] leading-[15px]",
                  e.amount > 0
                    ? "text-yosun"
                    : Math.abs(e.amount) >= 500_000
                      ? "text-foreground"
                      : "text-soluk",
                  past && "opacity-60",
                )}
                title={`${e.name}${e.count > 1 ? ` ×${e.count}` : ""} ${money(e.amount, { signed: true })}`}
              >
                {/* Ad kısalır, tutar her zaman okunur kalır (tam hali title'da). */}
                <span className="min-w-0 truncate">
                  {e.name}
                  {e.count > 1 && ` ×${e.count}`}
                </span>
                <span className="ml-auto shrink-0 font-medium whitespace-nowrap">
                  {e.amount > 0 ? "+" : "−"}
                  {moneyBare(e.amount)}
                </span>
              </span>
            ))}
          {inMonth && events.length > 3 && (
            <span className="text-soluk-2 text-[11px] font-medium">
              {t.almanac.moreItems(events.length - 3)}
            </span>
          )}
          {inMonth && day && !empty && (
            <span
              className={cn(
                "mt-auto text-right text-[12px] font-semibold whitespace-nowrap",
                negative ? "text-muhur-acik" : under ? "text-pirinc" : "text-soluk",
              )}
              title={under ? t.almanac.belowBuffer : undefined}
            >
              {moneyShort(day.closing)}
            </span>
          )}
        </Popover.Trigger>
      </div>
    );
  }

  return (
    <div className={PAGE_PAD}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1
            className="text-[30px] leading-tight font-bold tracking-[-0.02em]"
            data-testid="month-title"
          >
            {monthTitle(month)}
          </h1>
          {!empty && (
            <p className="text-soluk mt-1 max-w-[80ch] text-sm" data-testid="prophecy">
              {t.almanac.have}{" "}
              {amountsHidden() ? (
                <span className="text-foreground font-semibold">{HIDDEN_AMOUNT}</span>
              ) : (
                <NumberFlow
                  value={balance / 100}
                  locales={localeOf(lang)}
                  format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
                  prefix={lang === "en" ? "₺" : undefined}
                  suffix={lang === "en" ? undefined : " ₺"}
                  className={cn(
                    "font-semibold whitespace-nowrap",
                    balance < 0 ? "text-muhur-acik" : "text-foreground",
                  )}
                />
              )}
              {lang === "en" ? "" : " "}
              {t.almanac.haveEnd}{" "}
              {monthNeg ? (
                <>
                  {t.almanac.negBefore(monthPhrase(month, today))}
                  <span className="text-muhur-acik font-semibold whitespace-nowrap">
                    {dayMonth(monthNeg.date)}
                  </span>
                  {t.almanac.negAfter}
                </>
              ) : month >= thisMonth && monthClose ? (
                <>{t.almanac.noNeg(monthPhrase(month, today))}</>
              ) : null}
              {monthClose && month >= thisMonth && (
                <>
                  {t.almanac.closing(monthName(Number(month.slice(5, 7))))}
                  <span
                    className={cn(
                      "font-semibold whitespace-nowrap",
                      monthClose.closing < 0 ? "text-muhur-acik" : "text-foreground",
                    )}
                  >
                    {money(monthClose.closing)}
                  </span>
                  .
                </>
              )}{" "}
              {!data.readOnly && (
                <button
                  type="button"
                  onClick={() => setReconciling(true)}
                  className="text-pirinc cursor-pointer font-semibold whitespace-nowrap underline-offset-4 hover:underline"
                  data-testid="reconcile-open"
                >
                  {t.reconcile.open}
                </button>
              )}
            </p>
          )}
        </div>
        <MonthStepper
          label={t.shell.pages.almanac}
          onPrev={() => setMonth(shiftMonth(month, -1))}
          onNext={() => setMonth(shiftMonth(month, 1))}
          onHome={() => setMonth(thisMonth)}
          atHome={month === thisMonth}
          homeLabel={t.almanac.backToThisMonth}
          prevLabel={t.common.prevMonth}
          nextLabel={t.common.nextMonth}
        />
      </div>

      {empty ? (
        <>
          <AlmanacEmpty balance={balance} onGoItems={onGoItems} />
          {calendar}
        </>
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1000px]:grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px]">
            {calendar}
            <Upcoming data={data} forecast={forecast} onPay={onPay} onEditPay={onEditPay} />
          </div>
          <RangeCalendars
            data={data}
            today={today}
            forecast={forecast}
            store={store}
            run={run}
            renderCell={renderCell}
            onGridKey={onGridKey}
          />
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
          {/* Kapsayıcı: kartlar pencereye değil sayfanın genişliğine göre dizilir. */}
          <div className="@container mt-4">
            <DashCards data={data} forecast={forecast} month={month} today={today} />
          </div>
        </>
      )}

      <ReconcileDialog
        open={reconciling}
        onClose={() => setReconciling(false)}
        data={data}
        today={today}
        balance={balance}
        store={store}
        run={run}
      />
      <DayPanel
        handle={dayHandle}
        data={data}
        forecast={forecast}
        today={today}
        onAdd={onAddOnDay}
        onPay={onPay}
        onEditPay={onEditPay}
        onEditTx={onEditTx}
      />
    </div>
  );
}
