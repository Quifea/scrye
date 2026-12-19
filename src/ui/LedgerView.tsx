/**
 * Defter: ayın sayfası. Başlıkta ay ve gezgin, altında dört kart (bakiye, gelir, gider,
 * harcanan/gelir), solda ayın hareketleri ya da kategori tablosu (gerçekleşen, bekleyen, aylık
 * sınır), sağda hızlı giriş ve ay özeti. Yıl kipinde 12 aylık tablo. Hesaplar `ledger.ts`,
 * `ledgerKpis.ts` ve `monthSummary.ts`'de; bu dosya yalnız yerleşim ve tablolar.
 */
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ArrowRight } from "lucide-react";
import type { IsoDate, Kurus } from "@/core";
import { diffDays, weekday } from "@/core";
import type { IconStyle, ScryeConfig, ScryeData, Transaction } from "@/storage";
import { cn } from "@/lib/utils";
import { MonthStepper } from "./PageHead";
import { useT } from "@/i18n/react";
import {
  categoryLabel,
  FEED_FILTERS,
  feedEvent,
  monthEntries,
  monthLedger,
  yearGrid,
  type FeedEntry,
  type FeedFilter,
  type LedgerRow,
  type MonthEntry,
  type MonthLedger,
  type YearGrid,
} from "./ledger";
import {
  amountInput,
  amountsHidden,
  buildForecast,
  categoriesOf,
  dayMonth,
  money,
  moneyBare,
  moneyShort,
  monthName,
  monthTitle,
  parseAmount,
  paymentFor,
  quickPayable,
  shiftMonth,
  weekdayName,
} from "./model";
import { MonthMovements } from "./Movements";
import { useRowMenu } from "./AppContextMenu";
import { MonthSummary } from "./MonthSummaryPanel";
import type { Run } from "./useScrye";
import { ledgerIsEmpty, suggestIncome } from "./firstRun";
import { balanceKpi, forecastDaysFor, monthKpis } from "./ledgerKpis";
import { aheadHorizonDays, aheadMonths } from "./ahead";
import { bufferAlert } from "./buffer";
import { AmountInput } from "./AmountInput";
import { filterAmountInput } from "./amountFilter";
import { OverspendCard, overspendFor } from "./OverspendCard";
import { rangeName } from "./RangeCalendars";
import { AheadTable } from "./AheadTable";
import { LedgerKpis } from "./KpiCards";
import { QuickEntry } from "./QuickEntry";
import { categoryColors } from "./monthSummary";
import { categoryStyle, chosenColors } from "./iconStyle";
import { Card, CardHead, CategoryBadge, Segmented } from "./ledgerUi";

interface Store {
  saveTransaction: (t: Transaction) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  saveConfig: (c: ScryeConfig) => Promise<void>;
}

interface Props {
  data: ScryeData;
  today: IsoDate;
  store: Store;
  run: Run;
  onEditTx: (t: Transaction) => void;
  /** Boş durumdaki "Düzenli'ye ekle" önerisi için sayfa geçişi. */
  onGoItems?: () => void;
}

type Mode = "month" | "ahead" | "year";

const AHEAD_DAY_KEY = "scrye.donemGunu";

/** Son seçilen dönem başı (bu bilgisayarda); yoksa ya da bozuksa 1 (takvim ayı). */
function readAheadDay(): number {
  try {
    const n = Number(localStorage.getItem(AHEAD_DAY_KEY));
    return Number.isInteger(n) && n >= 1 && n <= 31 ? n : 1;
  } catch {
    return 1;
  }
}

/** Ay kipinde soldaki kartın görünümü: ayın hareketleri ya da kategori tablosu. */
export type LedgerTab = "categories" | "movements";

/**
 * Görünüm Shell'de tutulur (sayfa değişince de korunur). `ask` Ctrl K ile her istenişte artar;
 * Defter o an yıl kipindeyse ay kipine döner.
 */
export interface LedgerTabState {
  tab: LedgerTab;
  ask: number;
}

export function LedgerView({
  data,
  today,
  store,
  run,
  onEditTx,
  view,
  onTab,
  onGoItems,
}: Props & { view: LedgerTabState; onTab: (tab: LedgerTab) => void }) {
  const t = useT();
  const l = t.ledger;
  const d = t.defter2;
  const thisMonth = today.slice(0, 7);
  const [mode, setMode] = useState<Mode>("month");
  const [month, setMonth] = useState(thisMonth);
  const [filter, setFilter] = useState<FeedFilter>("all");
  const year = Number(month.slice(0, 4));
  const tab = view.tab;
  const [seenAsk, setSeenAsk] = useState(view.ask);
  if (view.ask !== seenAsk) {
    setSeenAsk(view.ask);
    setMode("month");
  }
  const empty = ledgerIsEmpty(data);
  const isYear = mode === "year";
  const isAhead = mode === "ahead";
  const atHome = isYear ? year === Number(today.slice(0, 4)) : month === thisMonth;

  // Ay sonu tahmini için tahmin, bakılan ayın son gününe kadar uzatılır; en az 12 ay.
  // 12 ay tablosunun dönem başı: 1 takvim ayı; Takvim'deki aylık dönem takvimlerinin günleri.
  const periodDays = useMemo(
    () => [
      ...new Set(
        (data.config.rangeCalendars ?? []).flatMap((c) =>
          c.spec.kind === "monthly" && c.spec.day !== 1 ? [c.spec.day] : [],
        ),
      ),
    ],
    [data.config.rangeCalendars],
  );
  const [aheadDayPref, setAheadDay] = useState(readAheadDay);
  const aheadDay = periodDays.includes(aheadDayPref) ? aheadDayPref : 1;
  const pickAheadDay = (day: number) => {
    setAheadDay(day);
    try {
      localStorage.setItem(AHEAD_DAY_KEY, String(day));
    } catch {
      /* yalnız tercih */
    }
  };
  const horizon = Math.max(forecastDaysFor(month, today), aheadHorizonDays(today, aheadDay));
  const forecast = useMemo(() => {
    try {
      return buildForecast(data, today, Math.min(horizon, 800));
    } catch {
      return null;
    }
  }, [data, today, horizon]);
  const ledger = useMemo(() => monthLedger(data, month, today), [data, month, today]);
  const kpis = monthKpis(ledger, month, today);
  const overspend = useMemo(() => overspendFor(data, month, today), [data, month, today]);
  const balance = balanceKpi(data, forecast, month, today);

  /**
   * Hareketlerdeki planlı satırı "Ödendi/Geldi" yapar: Takvim'deki tek tık akışıyla aynı
   * (`quickPayable` + `paymentFor`, bildirimde "Geri al"). Yalnız günü gelmiş tekrar.
   */
  const payEntry = async (e: FeedEntry) => {
    const event = feedEvent(e, today);
    if (!event || !quickPayable(event, today)) return;
    const tx = paymentFor(event, data, today, new Set(data.transactions.map((x) => x.id)));
    if (!(await run(() => store.saveTransaction(tx)))) return;
    toast.success(t.shell.paidOne(event.name, event.kind === "income", money(tx.amount)), {
      action: {
        label: t.common.undo,
        onClick: () => void run(() => store.deleteTransaction(tx.id), t.common.undone),
      },
    });
  };

  const ahead = useMemo(
    () => (isAhead && forecast ? aheadMonths(data, forecast, today, aheadDay) : null),
    [isAhead, data, forecast, today, aheadDay],
  );
  // Tampon: 12 ayın son gününe kadar eşiğin altına inilen ilk gün.
  const aheadBuffer = useMemo(() => {
    const amount = data.config.buffer;
    const last = ahead?.months.at(-1)?.end;
    if (!amount || !forecast || !last) return undefined;
    const days = forecast.days.filter((d) => d.date <= last);
    return { amount, firstBelow: bufferAlert(days, amount).firstBelow };
  }, [ahead, forecast, data.config.buffer]);

  const subtitle = isAhead
    ? aheadDay !== 1
      ? t.ahead.periodLine(aheadDay)
      : periodDays.length
        ? t.ahead.line
        : `${t.ahead.line} · ${t.ahead.periodHint}`
    : isYear
      ? d.yearLine
      : balance.tense === "current"
        ? d.todayLine(dayMonth(today), weekdayName(weekday(today), "long"), balance.daysLeft)
        : balance.tense === "past"
          ? d.pastLine(
              (Number(thisMonth.slice(0, 4)) - year) * 12 +
                Number(thisMonth.slice(5, 7)) -
                Number(month.slice(5, 7)),
            )
          : d.futureLine(diffDays(today, `${month}-01`));

  return (
    <div className="px-8 pt-3 pb-12" data-testid="ledger">
      {/*
       * Başlık (Faz 11): solda dönem ve alt satır; sağda tek küme: ‹ Bugün › gezgini ve Ay/Yıl.
       * Gezgin artık başlığın yanında boşta durmaz, denetimler bir arada.
       */}
      <div className="mt-2 mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="m-0 text-[30px] leading-tight font-bold tracking-[-0.02em]">
            <span className="sr-only">{l.title}: </span>
            <span data-testid="ledger-period">
              {isAhead ? t.ahead.title : isYear ? year : monthTitle(month)}
            </span>
          </h1>
          <p className="text-soluk m-0 mt-1 text-sm">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAhead && periodDays.length > 0 && (
            <Segmented<string>
              value={String(aheadDay)}
              onChange={(v) => pickAheadDay(Number(v))}
              label={t.ahead.basis}
              size="sm"
              data-testid="ahead-basis"
              options={[
                { value: "1", label: t.ahead.calendarMonth },
                ...periodDays.map((day) => {
                  const cal = data.config.rangeCalendars!.find(
                    (c) => c.spec.kind === "monthly" && c.spec.day === day,
                  )!;
                  return { value: String(day), label: rangeName(cal, t) };
                }),
              ]}
            />
          )}
          {!isAhead && (
            <MonthStepper
              label={isYear ? l.year : l.month}
              onPrev={() => setMonth(shiftMonth(month, isYear ? -12 : -1))}
              onNext={() => setMonth(shiftMonth(month, isYear ? 12 : 1))}
              onHome={() => setMonth(isYear ? `${today.slice(0, 4)}${month.slice(4)}` : thisMonth)}
              atHome={atHome}
              homeLabel={isYear ? d.backToYear : d.backToMonth}
              prevLabel={isYear ? l.prevYear : t.common.prevMonth}
              nextLabel={isYear ? l.nextYear : t.common.nextMonth}
              testId="ledger-home"
            />
          )}
          <Segmented<Mode>
            value={mode}
            onChange={setMode}
            label={l.view}
            data-testid="ledger-mode"
            options={[
              { value: "month", label: l.month },
              { value: "ahead", label: t.ahead.tab, testId: "mode-ahead" },
              { value: "year", label: l.year },
            ]}
          />
        </div>
      </div>

      {isAhead ? (
        ahead && (
          <AheadTable
            summary={ahead}
            buffer={aheadBuffer}
            periodic={aheadDay !== 1}
            onPick={(ym) => {
              setMonth(ym);
              setMode("month");
            }}
          />
        )
      ) : isYear ? (
        <YearTable
          grid={yearGrid(data, year, today)}
          onPick={(ym) => {
            setMonth(ym);
            setMode("month");
          }}
        />
      ) : (
        <>
          <LedgerKpis kpis={kpis} balance={balance} accountCount={data.accounts.length} />
          <OverspendCard list={overspend} month={month} onCategories={() => onTab("categories")} />
          <div className="grid grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] items-start gap-4 max-lg:grid-cols-1">
            <Card aria-label={tab === "movements" ? t.ledgerTabs.movements : l.monthTable}>
              {empty ? (
                <LedgerEmptyCard nick={data.config.nick} onGoItems={onGoItems} />
              ) : (
                <>
                  <CardHead>
                    <Segmented<LedgerTab>
                      value={tab}
                      onChange={onTab}
                      label={t.ledgerTabs.view}
                      data-testid="ledger-tab"
                      options={[
                        {
                          value: "movements",
                          label: t.ledgerTabs.movements,
                          testId: "tab-movements",
                        },
                        { value: "categories", label: t.ledgerTabs.categories },
                      ]}
                    />
                    {tab === "movements" && (
                      <div
                        className="flex flex-wrap gap-1.5"
                        role="radiogroup"
                        aria-label={d.filter}
                        data-testid="ledger-filter"
                      >
                        {FEED_FILTERS.map((f) => (
                          <button
                            key={f}
                            type="button"
                            role="radio"
                            aria-checked={filter === f}
                            onClick={() => setFilter(f)}
                            className={cn(
                              "cursor-pointer rounded-full border px-3 py-1 text-[12.5px] font-semibold transition-colors focus-visible:outline-2",
                              filter === f
                                ? "bg-pirinc/12 text-pirinc border-transparent"
                                : "text-soluk hover:text-foreground hover:bg-yuzey-2",
                            )}
                          >
                            {d.filters[f]}
                          </button>
                        ))}
                      </div>
                    )}
                  </CardHead>
                  {tab === "movements" ? (
                    <MonthMovements
                      data={data}
                      month={month}
                      today={today}
                      filter={filter}
                      onEditTx={onEditTx}
                      onPay={data.readOnly ? undefined : payEntry}
                    />
                  ) : (
                    <MonthTable
                      data={data}
                      ledger={ledger}
                      month={month}
                      today={today}
                      store={store}
                      run={run}
                      onEditTx={onEditTx}
                      onGoItems={onGoItems}
                    />
                  )}
                </>
              )}
            </Card>
            <div className="grid gap-4">
              <QuickEntry data={data} today={today} store={store} run={run} />
              {!empty && <MonthSummary data={data} month={month} today={today} />}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ---------- boş defter ----------

function LedgerEmptyCard({ nick, onGoItems }: { nick?: string; onGoItems?: () => void }) {
  const t = useT();
  const f = t.firstRun;
  const step = (n: number, title: ReactNode, help: string) => (
    <li className="grid grid-cols-[2.25rem_1fr] items-start gap-x-3">
      <span className="bg-pirinc/12 text-pirinc grid size-9 place-items-center rounded-full text-sm font-bold">
        {n}
      </span>
      <div>
        <p className="m-0 text-[15px] font-semibold">{title}</p>
        <p className="text-soluk m-0 mt-1 max-w-[56ch] text-sm">{help}</p>
      </div>
    </li>
  );
  return (
    <div className="py-2" data-testid="ledger-empty">
      <p className="m-0 mb-5 text-lg font-bold tracking-tight">{f.ledgerHello(nick)}</p>
      <ol className="m-0 grid list-none gap-5 p-0">
        {step(1, t.defter2.emptyFirst, f.ledgerFirstHelp)}
        {step(
          2,
          onGoItems ? (
            <button
              type="button"
              onClick={onGoItems}
              className="text-pirinc inline-flex cursor-pointer items-center gap-1.5 text-left hover:underline focus-visible:outline-2"
              data-testid="ledger-empty-recurring"
            >
              {f.ledgerSecond}
              <ArrowRight className="size-4" />
            </button>
          ) : (
            f.ledgerSecond
          ),
          f.ledgerSecondHelp,
        )}
      </ol>
    </div>
  );
}

// ---------- ay tablosu (kategoriler) ----------

const TH = "text-soluk-2 px-2 pb-2 text-xs font-bold tracking-[0.06em] uppercase";

function MonthTable({
  data,
  ledger,
  month,
  today,
  store,
  run,
  onEditTx,
  onGoItems,
}: {
  data: ScryeData;
  ledger: MonthLedger;
  month: string;
  today: IsoDate;
  store: Store;
  run: Run;
  onEditTx: (t: Transaction) => void;
  onGoItems?: () => void;
}) {
  const tt = useT();
  const l = tt.ledger;
  const [open, setOpen] = useState<string | null>(null);
  const t = ledger.totals;
  const past = month < today.slice(0, 7);
  const colors = useMemo(
    () =>
      categoryColors(
        categoriesOf(data),
        [...ledger.income, ...ledger.expense].map((r) => r.category),
        chosenColors(data),
      ),
    [data, ledger],
  );
  const saveBudget = (category: string, value: Kurus | null) => {
    const budgets = { ...data.config.budgets };
    const key = Object.keys(budgets).find(
      (k) => k.toLocaleLowerCase("tr") === category.toLocaleLowerCase("tr"),
    );
    if (key) delete budgets[key];
    if (value !== null) budgets[category] = value;
    return run(
      () =>
        store.saveConfig({
          ...data.config,
          budgets: Object.keys(budgets).length ? budgets : undefined,
        }),
      value === null ? l.limitRemoved(category) : l.limitSaved(category),
    );
  };
  const entriesOf = (row: LedgerRow, kind: "income" | "expense") =>
    monthEntries(data, month, kind, row.category);

  const section = (kind: "income" | "expense", rows: LedgerRow[], title: string) => (
    <tbody data-testid={`ledger-${kind}`}>
      <tr>
        <th colSpan={5} scope="colgroup" className={cn(TH, "pt-4 text-left")}>
          {title}
        </th>
      </tr>
      {rows.length === 0 && (
        <tr>
          <td colSpan={5} className="text-soluk px-2 py-2 text-sm">
            {kind === "income" ? l.noIncome : l.noExpense}
            {kind === "income" && onGoItems && suggestIncome(data) && (
              <button
                type="button"
                onClick={onGoItems}
                className="text-pirinc ml-2 cursor-pointer font-semibold hover:underline focus-visible:outline-2"
                data-testid="ledger-add-income"
              >
                {tt.firstRun.addIncome} →
              </button>
            )}
          </td>
        </tr>
      )}
      {rows.map((row) => {
        const id = `${kind}:${row.category}`;
        const expanded = open === id;
        const entries = expanded ? entriesOf(row, kind) : [];
        return (
          <LedgerLine
            key={id}
            row={row}
            kind={kind}
            color={colors.get(row.category.toLocaleLowerCase("tr")) ?? -1}
            style={categoryStyle(data, row.category)}
            expanded={expanded}
            onToggle={() => setOpen(expanded ? null : id)}
            entries={entries}
            past={past}
            onEditTx={onEditTx}
            onBudget={kind === "expense" && !data.readOnly ? saveBudget : undefined}
          />
        );
      })}
    </tbody>
  );

  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <table
        className="w-full min-w-[560px] border-collapse text-[14px]"
        data-testid="ledger-month"
      >
        <thead>
          <tr className="border-b">
            <th scope="col" className={cn(TH, "text-left")}>
              {tt.common.category}
            </th>
            <th scope="col" className={cn(TH, "w-26 text-right")}>
              {l.actual}
            </th>
            <th scope="col" className={cn(TH, "w-26 text-right")}>
              {past ? l.unpaid : l.pending}
            </th>
            <th scope="col" className={cn(TH, "w-26 text-right")}>
              {l.monthTotal}
            </th>
            <th scope="col" className={cn(TH, "w-32 text-right")}>
              {l.limit}
            </th>
          </tr>
        </thead>
        {section("income", ledger.income, tt.common.incomes)}
        {section("expense", ledger.expense, tt.common.expenses)}
        <tfoot>
          <tr className="border-t">
            <th scope="row" className="px-2 pt-3.5 text-left text-[15px] font-bold">
              {l.net}
            </th>
            <NetCell value={t.net.actual} />
            <NetCell value={t.net.pending} />
            <NetCell value={t.net.expected} strong />
            <td />
          </tr>
          <tr>
            <td colSpan={5} className="text-soluk-2 px-2 pt-2 text-xs">
              {l.totals(moneyShort(t.income.expected), moneyShort(t.expense.expected))}{" "}
              {past ? l.unpaidNote : l.pendingNote}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function NetCell({ value, strong }: { value: Kurus; strong?: boolean }) {
  return (
    <td
      className={cn(
        "px-2 pt-3.5 text-right font-semibold whitespace-nowrap",
        value < 0 ? "text-muhur-acik" : value > 0 && "text-yosun",
        strong && "text-[15px] font-bold",
      )}
    >
      {money(value, { signed: true })}
    </td>
  );
}

function LedgerLine({
  row,
  kind,
  color,
  style,
  expanded,
  onToggle,
  entries,
  past,
  onEditTx,
  onBudget,
}: {
  row: LedgerRow;
  kind: "income" | "expense";
  color: number;
  style?: IconStyle;
  expanded: boolean;
  onToggle: () => void;
  entries: MonthEntry[];
  past: boolean;
  onEditTx: (t: Transaction) => void;
  onBudget?: (category: string, value: Kurus | null) => Promise<boolean>;
}) {
  const t = useT();
  const l = t.ledger;
  const menu = useRowMenu();
  const sign = (v: Kurus) => (kind === "income" ? v : -v);
  return (
    <>
      <tr
        className={cn("border-b border-b-(--cizgi)/60 last:border-b-0", expanded && "bg-yuzey-2")}
        data-testid="ledger-row"
      >
        <th scope="row" className="px-2 py-2 text-left font-normal">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            className="flex w-full min-w-0 cursor-pointer items-center gap-3 text-left focus-visible:outline-2"
          >
            <CategoryBadge category={row.category} color={color} style={style} size="sm" />
            <span className="min-w-0">
              <span className="block truncate text-[14.5px] font-semibold">
                {categoryLabel(row.category)}
              </span>
              {row.items.length > 0 && (
                <span className="text-soluk block truncate text-xs">{row.items.join(", ")}</span>
              )}
            </span>
          </button>
        </th>
        <td className="px-2 py-2 text-right whitespace-nowrap">
          {row.actual ? money(sign(row.actual)) : <span className="text-soluk-2">–</span>}
        </td>
        <td
          className={cn(
            "px-2 py-2 text-right whitespace-nowrap",
            past && row.pending ? "text-muhur-acik" : "text-soluk",
          )}
          title={past && row.pending ? l.unpaidTitle : undefined}
        >
          {row.pending ? money(sign(row.pending)) : <span className="text-soluk-2">–</span>}
        </td>
        <td
          className={cn(
            "px-2 py-2 text-right font-bold whitespace-nowrap",
            kind === "income" && "text-yosun",
            row.over && "text-muhur-acik",
          )}
        >
          {money(sign(row.expected))}
        </td>
        <td className="px-2 py-2 text-right">
          {onBudget ? <BudgetCell row={row} save={onBudget} /> : null}
        </td>
      </tr>
      {expanded && (
        <tr className="bg-yuzey-2">
          <td colSpan={5} className="px-4 pt-0 pb-3 pl-[3.25rem]">
            {entries.length === 0 ? (
              <p className="text-soluk m-0 text-sm">
                {l.noEntries}
                {row.pending > 0 && row.items.length > 0
                  ? l.plannedItems(past, row.items.join(", "))
                  : "."}
              </p>
            ) : (
              <ul className="m-0 list-none p-0 text-sm">
                {entries.map(({ tx, date, amount, part }) => (
                  <li
                    key={`${tx.id}:${part ?? ""}`}
                    onContextMenu={menu({
                      type: "tx",
                      tx,
                      amount: sign(amount),
                      title: tx.note || categoryLabel(row.category),
                    })}
                  >
                    <button
                      type="button"
                      onClick={() => onEditTx(tx)}
                      className="hover:text-pirinc flex w-full cursor-pointer items-baseline gap-3 py-1 text-left"
                    >
                      <span className="text-soluk w-24 shrink-0">{dayMonth(date)}</span>
                      <span className="min-w-0 flex-1 truncate">
                        {tx.note || categoryLabel(row.category)}
                        {part && (
                          <span className="text-soluk ml-2">
                            {l.part(part, moneyShort(tx.amount))}
                          </span>
                        )}
                      </span>
                      <span className="font-semibold whitespace-nowrap">{money(sign(amount))}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

/** Aylık sınır: tıklayınca yerinde yazılır; Enter kaydeder, boş bırakmak kaldırır. */
function BudgetCell({
  row,
  save,
}: {
  row: LedgerRow;
  save: (category: string, value: Kurus | null) => Promise<boolean>;
}) {
  const tt = useT();
  const l = tt.ledger;
  const name = categoryLabel(row.category);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const start = () => {
    setText(row.budget ? amountInput(row.budget) : "");
    setEditing(true);
  };
  const commit = async () => {
    const t = text.trim();
    if (!t) {
      if (row.budget !== undefined) await save(row.category, null);
      setEditing(false);
      return;
    }
    const v = parseAmount(t);
    if (v === null) {
      toast.error(l.limitHint);
      return;
    }
    if (v !== row.budget) await save(row.category, v);
    setEditing(false);
  };
  if (editing)
    return (
      <AmountInput
        autoFocus
        aria-label={l.limitOf(name)}
        type={amountsHidden() ? "password" : "text"}
        value={text}
        onChange={(e) => setText(filterAmountInput(e.target.value))}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === "Enter") void commit();
          if (e.key === "Escape") setEditing(false);
        }}
        placeholder={l.limitPlaceholder}
        wrapperClassName="ml-auto w-36"
        className="border-pirinc bg-card placeholder:text-soluk-2 h-8 rounded-full border px-3 text-right text-[13px] outline-none focus-visible:outline-none"
        data-testid="budget-input"
      />
    );
  if (row.budget === undefined)
    return (
      <button
        type="button"
        onClick={start}
        className="text-soluk-2 hover:text-pirinc cursor-pointer text-xs font-semibold focus-visible:outline-2"
        aria-label={l.setLimitFor(name)}
      >
        {l.setLimit}
      </button>
    );
  const ratio = Math.min(1, row.expected / Math.max(1, row.budget));
  const left = row.budget - row.expected;
  const leftText = left < 0 ? l.over(moneyShort(-left)) : l.left(moneyShort(left));
  return (
    <button
      type="button"
      onClick={start}
      className="ml-auto grid w-28 cursor-pointer gap-1.5 text-right focus-visible:outline-2"
      aria-label={l.changeLimit(name)}
      title={leftText}
      data-testid="budget-cell"
    >
      <span className="text-xs whitespace-nowrap">
        <b className={cn("font-semibold", row.over && "text-muhur-acik")}>
          {moneyBare(row.expected)}
        </b>
        <span className="text-soluk"> / {moneyShort(row.budget)}</span>
        <span className="sr-only">, {leftText}</span>
      </span>
      <span className="bg-yuzey-2 block h-1.5 overflow-hidden rounded-full" aria-hidden="true">
        <span
          className={cn("block h-full rounded-full", row.over ? "bg-muhur" : "bg-pirinc")}
          style={{ width: `${Math.round(ratio * 100)}%` }}
        />
      </span>
    </button>
  );
}

// ---------- yıl tablosu ----------

function YearTable({ grid, onPick }: { grid: YearGrid; onPick: (ym: string) => void }) {
  const tt = useT();
  const l = tt.ledger;
  const cell = (v: Kurus, i: number, sign: 1 | -1, extra?: string) => (
    <td
      key={i}
      className={cn(
        "px-1.5 py-2 text-right whitespace-nowrap",
        grid.kind[i] === "future" && "text-soluk",
        grid.kind[i] === "current" && "bg-pirinc/8",
        extra,
      )}
    >
      {v ? moneyShort(sign * v) : <span className="text-soluk-2">–</span>}
    </td>
  );
  const rows = (list: YearGrid["income"], sign: 1 | -1, title: string, kind: string) => (
    <tbody data-testid={`year-${kind}`}>
      <tr>
        <th colSpan={14} scope="colgroup" className={cn(TH, "pt-4 text-left")}>
          {title}
        </th>
      </tr>
      {list.map((r) => (
        <tr key={r.category} className="hover:bg-yuzey-2/60 border-b border-b-(--cizgi)/60">
          <th scope="row" className="px-2 py-2 text-left font-semibold whitespace-nowrap">
            {categoryLabel(r.category)}
          </th>
          {r.values.map((v, i) => cell(v, i, sign))}
          <td className="px-2 py-2 text-right font-bold whitespace-nowrap">
            {moneyShort(sign * r.total)}
          </td>
        </tr>
      ))}
    </tbody>
  );
  const t = grid.totals;
  const yearNet = t.cumulative.at(-1) ?? 0;
  return (
    <Card aria-label={l.yearTable} className="pt-4">
      <div className="overflow-x-auto">
        <table
          className="w-full min-w-[1040px] border-collapse text-[13.5px]"
          data-testid="ledger-year"
        >
          <thead>
            <tr className="border-b">
              <th scope="col" className={cn(TH, "pt-1 text-left")}>
                {tt.common.category}
              </th>
              {grid.months.map((ym, i) => (
                <th
                  key={ym}
                  scope="col"
                  className={cn(
                    TH,
                    "px-1.5 pt-1 text-right",
                    grid.kind[i] === "current" && "bg-pirinc/8 text-pirinc rounded-t-md",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onPick(ym)}
                    className="hover:text-foreground cursor-pointer uppercase focus-visible:outline-2"
                    aria-label={l.openMonth(monthTitle(ym))}
                  >
                    {monthName(i + 1).slice(0, 3)}
                  </button>
                </th>
              ))}
              <th scope="col" className={cn(TH, "pt-1 text-right")}>
                {l.yearTotal}
              </th>
            </tr>
          </thead>
          {rows(grid.income, 1, tt.common.incomes, "income")}
          {rows(grid.expense, -1, tt.common.expenses, "expense")}
          <tfoot>
            <tr className="border-t">
              <th scope="row" className="px-2 pt-3 text-left text-[15px] font-bold">
                {l.net}
              </th>
              {t.net.map((v, i) =>
                cell(
                  v,
                  i,
                  1,
                  cn("pt-3 font-semibold", v < 0 ? "text-muhur-acik" : v > 0 && "text-yosun"),
                ),
              )}
              <td
                className={cn(
                  "px-2 pt-3 text-right font-bold whitespace-nowrap",
                  yearNet < 0 ? "text-muhur-acik" : "text-yosun",
                )}
              >
                {moneyShort(yearNet)}
              </td>
            </tr>
            <tr className="text-soluk text-[12.5px]">
              <th scope="row" className="px-2 py-1 text-left font-normal">
                {l.cumulative}
              </th>
              {t.cumulative.map((v, i) => cell(v, i, 1, v < 0 ? "text-muhur-acik" : undefined))}
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-soluk-2 m-0 mt-3 text-xs">{tt.defter2.yearNote}</p>
    </Card>
  );
}
