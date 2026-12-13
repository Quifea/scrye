/**
 * Defter: günlük harcamayı pencere açmadan yazma, bugün/hafta/ay toplamı, aylık kategori
 * tablosu (gerçekleşen, bekleyen, bütçe) ya da ayın hareketleri, ve 12 aylık yıl tablosu.
 * Hesaplar `ledger.ts`'de.
 */
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { X } from "lucide-react";
import type { IsoDate, Kurus } from "@/core";
import { addDays } from "@/core";
import type { ScryeConfig, ScryeData, Transaction } from "@/storage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { t as dictOf } from "@/i18n";
import { useT } from "@/i18n/react";
import {
  categoryLabel,
  dailySpending,
  monthEntries,
  monthLedger,
  type MonthEntry,
  yearGrid,
  type LedgerRow,
  type MonthLedger,
  type YearGrid,
} from "./ledger";
import {
  amountInput,
  amountsHidden,
  categoriesOf,
  dayMonth,
  money,
  moneyShort,
  monthName,
  monthTitle,
  newTransactionId,
  parseAmount,
  shiftMonth,
} from "./model";
import { MonthMovements } from "./Movements";
import { MonthSummary } from "./MonthSummaryPanel";
import type { Run } from "./useScrye";
import { ledgerIsEmpty, suggestIncome } from "./firstRun";
import { LedgerEmpty } from "./EmptyStates";
import { DatePicker } from "./DatePicker";
import { useFeatures } from "./features";
import {
  accountForMethod,
  availableMethods,
  PAY_METHODS,
  resolveMethod,
  type PayMethod,
} from "./payMethod";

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

type Mode = "month" | "year";

/** Ay kipinde tablonun yerine geçen görünüm: kategori tablosu ya da ayın hareket listesi. */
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
  const [mode, setMode] = useState<Mode>("month");
  const [month, setMonth] = useState(today.slice(0, 7));
  const year = Number(month.slice(0, 4));
  const tab = view.tab;
  const [seenAsk, setSeenAsk] = useState(view.ask);
  if (view.ask !== seenAsk) {
    setSeenAsk(view.ask);
    setMode("month");
  }

  return (
    <div className="max-w-6xl px-8 pt-7 pb-12" data-testid="ledger">
      <div className="mb-6 flex flex-wrap items-baseline gap-4">
        <h1 className="font-display text-[44px] leading-none font-medium">{l.title}</h1>
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          <ToggleGroup
            value={[mode]}
            onValueChange={(v: string[]) => v[0] && setMode(v[0] as Mode)}
            variant="outline"
            aria-label={l.view}
            data-testid="ledger-mode"
          >
            <ToggleGroupItem value="month">{l.month}</ToggleGroupItem>
            <ToggleGroupItem value="year">{l.year}</ToggleGroupItem>
          </ToggleGroup>
          <Button
            variant="outline"
            onClick={() => setMonth(shiftMonth(month, mode === "year" ? -12 : -1))}
            aria-label={mode === "year" ? l.prevYear : t.common.prevMonth}
          >
            ‹
          </Button>
          <span
            className="font-display min-w-36 self-center text-center text-xl"
            data-testid="ledger-period"
          >
            {mode === "year" ? year : monthTitle(month)}
          </span>
          <Button
            variant="outline"
            onClick={() => setMonth(shiftMonth(month, mode === "year" ? 12 : 1))}
            aria-label={mode === "year" ? l.nextYear : t.common.nextMonth}
          >
            ›
          </Button>
        </div>
      </div>

      <QuickEntry data={data} today={today} store={store} run={run} />
      {ledgerIsEmpty(data) ? (
        <LedgerEmpty nick={data.config.nick} onGoItems={onGoItems} />
      ) : (
        <Today data={data} today={today} store={store} run={run} onEditTx={onEditTx} />
      )}

      {ledgerIsEmpty(data) ? null : mode === "month" ? (
        <>
          <MonthSummary data={data} month={month} today={today} />
          <ToggleGroup
            value={[tab]}
            onValueChange={(v: string[]) => v[0] && onTab(v[0] as LedgerTab)}
            aria-label={t.ledgerTabs.view}
            className="mb-2"
            data-testid="ledger-tab"
          >
            <ToggleGroupItem value="categories" className="text-soluk">
              {t.ledgerTabs.categories}
            </ToggleGroupItem>
            <ToggleGroupItem value="movements" className="text-soluk" data-testid="tab-movements">
              {t.ledgerTabs.movements}
            </ToggleGroupItem>
          </ToggleGroup>
          {tab === "movements" ? (
            <MonthMovements data={data} month={month} onEditTx={onEditTx} />
          ) : (
            <MonthTable
              data={data}
              ledger={monthLedger(data, month, today)}
              month={month}
              today={today}
              store={store}
              run={run}
              onEditTx={onEditTx}
              onGoItems={onGoItems}
            />
          )}
        </>
      ) : (
        <YearTable
          grid={yearGrid(data, year, today)}
          onPick={(ym) => {
            setMonth(ym);
            setMode("month");
          }}
        />
      )}
    </div>
  );
}

// ---------- hızlı giriş ----------

/** Son 60 günde en çok kullanılan gider kategorileri önce; sonra listenin kalanı. */
function frequentCategories(data: ScryeData, today: IsoDate): string[] {
  const since = addDays(today, -60);
  const count = new Map<string, number>();
  for (const t of data.transactions) {
    if (t.kind !== "expense" || !t.category || t.date < since) continue;
    count.set(t.category, (count.get(t.category) ?? 0) + 1);
  }
  // Hiç geçmiş yoksa günlük harcamaya en yakın olanlar önce. İki dilin adları da tanınır:
  // Türkçe veri İngilizce arayüzde de aynı sıraya girer.
  const tr = dictOf("tr").categories;
  const en = dictOf("en").categories;
  const daily = (name: string) => {
    const i = Math.max(tr.daily.indexOf(name), en.daily.indexOf(name));
    return i < 0 ? tr.daily.length : i;
  };
  // Planlı kalemlere ait türler (kart, fatura, abonelik) günlük girişte sona.
  const late = new Set([...tr.late, ...en.late]);
  const salary = new Set([tr.salary, en.salary]);
  const all = categoriesOf(data).filter((c) => !salary.has(c));
  return [...all].sort(
    (a, b) =>
      Number(late.has(a)) - Number(late.has(b)) ||
      (count.get(b) ?? 0) - (count.get(a) ?? 0) ||
      daily(a) - daily(b),
  );
}

function QuickEntry({
  data,
  today,
  store,
  run,
}: {
  data: ScryeData;
  today: IsoDate;
  store: Store;
  run: Run;
}) {
  const t = useT();
  const l = t.ledger;
  // Sıra açılışta bir kez belirlenir; her kayıttan sonra çipler yer değiştirmesin.
  const [cats] = useState(() => frequentCategories(data, today));
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState(cats[0] ?? "");
  const [note, setNote] = useState("");
  const [wantedMethod, setMethod] = useState<PayMethod | undefined>(undefined);
  // Hesaplar değişirse (silinen hesap) seçim geçersiz kalmasın: her çizimde çözülür.
  const method = resolveMethod(data, wantedMethod);
  const available = availableMethods(data.accounts);
  const cardsOn = useFeatures(data).cards;
  const [day, setDay] = useState<"today" | "yesterday" | "other">("today");
  const [otherDate, setOtherDate] = useState<IsoDate>(() => addDays(today, -2));
  const [error, setError] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const date = day === "today" ? today : day === "yesterday" ? addDays(today, -1) : otherDate;

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const value = parseAmount(amount);
    if (value === null) {
      setError(
        parseAmount(amount.replace(/\d{4,}$/, "1")) !== null &&
          amount.replace(/\D/g, "").length > 11
          ? l.tooBig
          : l.quickHint,
      );
      amountRef.current?.focus();
      return;
    }
    setError(null);
    const tx: Transaction = {
      id: newTransactionId(date, new Set(data.transactions.map((x) => x.id))),
      date,
      kind: "expense",
      amount: value,
      category: category || undefined,
      accountId: method ? accountForMethod(data.accounts, method) : undefined,
      note: note.trim() || undefined,
    };
    const ok = await run(() => store.saveTransaction(tx));
    if (!ok) return;
    toast.success(l.written(money(value), category), {
      action: {
        label: t.common.undo,
        onClick: () => void run(() => store.deleteTransaction(tx.id), t.common.undone),
      },
    });
    setAmount("");
    setNote("");
    setDay("today"); // Dün ya da başka gün yalnız bu kayıt için.
    amountRef.current?.focus();
  };

  return (
    <form
      onSubmit={submit}
      className="bg-sayfa rounded-md border border-b-2 border-b-[var(--pirinc)] px-5 pt-4 pb-3"
      aria-label={l.writeExpense}
      data-testid="quick-entry"
    >
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="quick-amount" className="font-display text-soluk text-xl italic">
          {day === "today" ? l.today : day === "yesterday" ? l.yesterday : l.thatDay}
        </label>
        <div className="relative">
          <Input
            id="quick-amount"
            ref={amountRef}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0"
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            className="font-display h-11 w-40 pr-8 text-right text-2xl md:text-2xl"
            data-testid="quick-amount"
          />
          <span className="text-soluk pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-lg">
            ₺
          </span>
        </div>
        <Input
          aria-label={t.common.note}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={l.notePlaceholder}
          className="h-11 min-w-48 flex-1"
          data-testid="quick-note"
        />
        {available.length > 1 && method && (
          <ToggleGroup
            value={[method]}
            onValueChange={(v: string[]) => v[0] && setMethod(v[0] as PayMethod)}
            variant="outline"
            aria-label={t.giris.payMethod}
            data-testid="quick-method"
          >
            {PAY_METHODS.map((m) => {
              const has = available.includes(m);
              // Kredi kartı özelliği kapalıysa (kart hesabı da yok) Kredi hiç gösterilmez.
              if (m === "credit" && !has && !cardsOn) return null;
              return (
                <ToggleGroupItem
                  key={m}
                  value={m}
                  disabled={!has}
                  title={has ? t.giris.methodTitles[m] : t.giris.noAccount[m]}
                  data-testid={`quick-method-${m}`}
                >
                  {t.giris.methods[m]}
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
        )}
        <ToggleGroup
          value={[day]}
          onValueChange={(v: string[]) => v[0] && setDay(v[0] as "today" | "yesterday" | "other")}
          variant="outline"
          aria-label={l.day}
        >
          <ToggleGroupItem value="today">{l.today}</ToggleGroupItem>
          <ToggleGroupItem value="yesterday">{l.yesterday}</ToggleGroupItem>
          <ToggleGroupItem value="other">{l.otherDay}</ToggleGroupItem>
        </ToggleGroup>
        {day === "other" && (
          <DatePicker
            label={t.common.date}
            value={otherDate}
            onChange={setOtherDate}
            max={today}
            today={today}
            className="h-11"
            data-testid="quick-date"
          />
        )}
        <Button type="submit" className="h-11" disabled={data.readOnly} data-testid="quick-save">
          {l.write}
        </Button>
      </div>
      <div
        className="mt-3 flex flex-wrap gap-1.5"
        role="radiogroup"
        aria-label={t.common.category}
        data-testid="quick-categories"
      >
        {cats.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={category === c}
            onClick={() => setCategory(c)}
            className={cn(
              "cursor-pointer rounded-sm border px-2.5 py-0.5 text-sm focus-visible:outline-2",
              category === c
                ? "border-[var(--pirinc)] bg-[var(--pirinc)] text-[var(--murekkep)]"
                : "text-soluk hover:text-foreground",
            )}
          >
            {c}
          </button>
        ))}
      </div>
      {error && <p className="text-muhur-acik mt-2 text-sm">{error}</p>}
    </form>
  );
}

// ---------- bugün ----------

function Today({ data, today, store, run, onEditTx }: Props) {
  const t = useT();
  const l = t.ledger;
  const d = dailySpending(data, today);
  const label = (x: Transaction) => x.note || x.category || t.common.spending;
  return (
    <section className="mt-5 mb-10" aria-label={l.todayLabel} data-testid="today">
      <p className="font-display text-[21px] leading-snug">
        {l.spent(moneyShort(d.today), moneyShort(d.week), moneyShort(d.month))}
        {d.installmentsThisMonth > 0 && (
          <span className="text-soluk">{l.installmentsElsewhere}</span>
        )}
        {d.allowance !== undefined && (
          <span className="text-soluk">
            {" "}
            {d.allowance > 0 ? l.allowance(moneyShort(d.allowance)) : l.budgetGone}
          </span>
        )}
      </p>
      {d.allowance === undefined && !data.readOnly && (
        <VariableBudgetPrompt data={data} store={store} run={run} />
      )}
      {d.todayList.length > 0 && (
        <ul className="m-0 mt-3 flex list-none flex-wrap gap-2 p-0" data-testid="today-list">
          {d.todayList.map((x) => (
            <li
              key={x.id}
              className="flex items-center gap-1 rounded-sm border py-0.5 pr-1 pl-2.5 text-sm"
            >
              <button
                type="button"
                className="cursor-pointer hover:underline"
                onClick={() => onEditTx(x)}
              >
                {label(x)} {moneyShort(x.amount)}
                {x.installments && x.installments > 1
                  ? `, ${t.common.installments(x.installments)}`
                  : ""}
              </button>
              <button
                type="button"
                aria-label={l.deleteEntry(label(x))}
                className="text-soluk hover:text-foreground grid size-5 cursor-pointer place-items-center rounded-sm"
                onClick={async () => {
                  if (!(await run(() => store.deleteTransaction(x.id)))) return;
                  toast.success(l.deletedEntry(label(x)), {
                    action: {
                      label: t.common.undo,
                      onClick: () => void run(() => store.saveTransaction(x), t.common.undone),
                    },
                  });
                }}
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------- ay tablosu ----------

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
        <th
          colSpan={5}
          scope="colgroup"
          className="font-display text-pirinc pt-6 pb-1 text-left text-xl font-medium italic"
        >
          {title}
        </th>
      </tr>
      {rows.length === 0 && (
        <tr>
          <td colSpan={5} className="text-soluk px-2 py-2">
            {kind === "income" ? l.noIncome : l.noExpense}
            {kind === "income" && onGoItems && suggestIncome(data) && (
              <button
                type="button"
                onClick={onGoItems}
                className="text-pirinc ml-2 cursor-pointer hover:underline focus-visible:outline-2"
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
            expanded={expanded}
            onToggle={() => setOpen(expanded ? null : id)}
            entries={entries}
            past={month < today.slice(0, 7)}
            onEditTx={onEditTx}
            onBudget={kind === "expense" && !data.readOnly ? saveBudget : undefined}
          />
        );
      })}
    </tbody>
  );

  return (
    <section aria-label={l.monthTable}>
      <table className="w-full border-collapse text-[16px]" data-testid="ledger-month">
        <thead>
          <tr className="text-soluk border-b text-left text-sm">
            <th scope="col" className="px-2 pb-2 font-normal">
              {tt.common.category}
            </th>
            <th scope="col" className="w-36 px-2 pb-2 text-right font-normal">
              {l.actual}
            </th>
            <th scope="col" className="w-36 px-2 pb-2 text-right font-normal">
              {month < today.slice(0, 7) ? l.unpaid : l.pending}
            </th>
            <th scope="col" className="w-36 px-2 pb-2 text-right font-normal">
              {l.monthTotal}
            </th>
            <th scope="col" className="w-52 px-2 pb-2 text-right font-normal">
              {l.limit}
            </th>
          </tr>
        </thead>
        {section("income", ledger.income, tt.common.incomes)}
        {section("expense", ledger.expense, tt.common.expenses)}
        <tfoot className="font-display text-lg">
          <tr className="border-t-2 border-t-[var(--cizgi)]">
            <th scope="row" className="px-2 pt-4 text-left font-medium">
              {l.net}
            </th>
            <NetCell value={t.net.actual} />
            <NetCell value={t.net.pending} />
            <NetCell value={t.net.expected} strong />
            <td />
          </tr>
          <tr className="text-soluk font-sans text-sm">
            <td colSpan={5} className="px-2 pt-1">
              {l.totals(moneyShort(t.income.expected), moneyShort(t.expense.expected))}
              {month < today.slice(0, 7) ? l.unpaidNote : l.pendingNote}
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

function NetCell({ value, strong }: { value: Kurus; strong?: boolean }) {
  return (
    <td
      className={cn(
        "px-2 pt-4 text-right",
        value < 0 ? "text-muhur-acik" : value > 0 && "text-yosun",
        strong && "font-bold",
      )}
    >
      {money(value, { signed: true })}
    </td>
  );
}

function LedgerLine({
  row,
  kind,
  expanded,
  onToggle,
  entries,
  past,
  onEditTx,
  onBudget,
}: {
  row: LedgerRow;
  kind: "income" | "expense";
  expanded: boolean;
  onToggle: () => void;
  entries: MonthEntry[];
  past: boolean;
  onEditTx: (t: Transaction) => void;
  onBudget?: (category: string, value: Kurus | null) => Promise<boolean>;
}) {
  const t = useT();
  const l = t.ledger;
  const sign = (v: Kurus) => (kind === "income" ? v : -v);
  return (
    <>
      <tr className={cn("border-b", expanded && "bg-sayfa")} data-testid="ledger-row">
        <th scope="row" className="px-2 py-2.5 text-left font-normal">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            className="cursor-pointer text-left focus-visible:outline-2"
          >
            <span className="text-[17px]">{categoryLabel(row.category)}</span>
            {row.items.length > 0 && (
              <span className="text-soluk ml-2 text-sm">{row.items.join(", ")}</span>
            )}
          </button>
        </th>
        <td className="px-2 py-2.5 text-right">{row.actual ? money(sign(row.actual)) : "–"}</td>
        <td
          className={cn(
            "px-2 py-2.5 text-right",
            past && row.pending ? "text-muhur-acik" : "text-soluk",
          )}
          title={past && row.pending ? l.unpaidTitle : undefined}
        >
          {row.pending ? money(sign(row.pending)) : "–"}
        </td>
        <td
          className={cn(
            "px-2 py-2.5 text-right",
            kind === "income" && "text-yosun",
            row.over && "text-muhur-acik",
          )}
        >
          {money(sign(row.expected))}
        </td>
        <td className="px-2 py-2.5 text-right">
          {onBudget ? <BudgetCell row={row} save={onBudget} /> : null}
        </td>
      </tr>
      {expanded && (
        <tr className="bg-sayfa border-b">
          <td colSpan={5} className="px-6 pt-1 pb-3">
            {entries.length === 0 ? (
              <p className="text-soluk text-sm">
                {l.noEntries}
                {row.pending > 0 && row.items.length > 0
                  ? l.plannedItems(past, row.items.join(", "))
                  : "."}
              </p>
            ) : (
              <ul className="m-0 list-none p-0 text-sm">
                {entries.map(({ tx, date, amount, part }) => (
                  <li key={`${tx.id}:${part ?? ""}`}>
                    <button
                      type="button"
                      onClick={() => onEditTx(tx)}
                      className="flex w-full cursor-pointer items-baseline gap-2 py-1 text-left hover:underline"
                    >
                      <span className="text-soluk w-20">{dayMonth(date)}</span>
                      <span>{tx.note || categoryLabel(row.category)}</span>
                      {part && (
                        <span className="text-soluk">{l.part(part, moneyShort(tx.amount))}</span>
                      )}
                      <span className="leader" aria-hidden="true" />
                      <span>{money(sign(amount))}</span>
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
      <Input
        autoFocus
        inputMode="decimal"
        aria-label={l.limitOf(name)}
        type={amountsHidden() ? "password" : "text"}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === "Enter") void commit();
          if (e.key === "Escape") setEditing(false);
        }}
        placeholder={l.limitPlaceholder}
        className="ml-auto h-8 w-36 text-right"
        data-testid="budget-input"
      />
    );
  if (row.budget === undefined)
    return (
      <button
        type="button"
        onClick={start}
        className="text-soluk/70 hover:text-foreground cursor-pointer text-sm focus-visible:outline-2"
        aria-label={l.setLimitFor(name)}
      >
        {l.setLimit}
      </button>
    );
  const ratio = Math.min(1, row.expected / Math.max(1, row.budget));
  const left = row.budget - row.expected;
  return (
    <button
      type="button"
      onClick={start}
      className="ml-auto grid w-44 cursor-pointer gap-1 text-right focus-visible:outline-2"
      aria-label={l.changeLimit(name)}
      data-testid="budget-cell"
    >
      <span className="text-sm">
        {moneyShort(row.budget)}
        <span className={cn("ml-1.5", left < 0 ? "text-muhur-acik" : "text-soluk")}>
          {left < 0 ? l.over(moneyShort(-left)) : l.left(moneyShort(left))}
        </span>
      </span>
      <span className="bg-cizgi block h-1 overflow-hidden rounded-full" aria-hidden="true">
        <span
          className={cn("block h-full", row.over ? "bg-muhur" : "bg-[var(--pirinc)]")}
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
        grid.kind[i] === "future" && "text-soluk italic",
        grid.kind[i] === "current" && "bg-sayfa",
        extra,
      )}
    >
      {v ? moneyShort(sign * v) : "–"}
    </td>
  );
  const rows = (list: YearGrid["income"], sign: 1 | -1, title: string, kind: string) => (
    <tbody data-testid={`year-${kind}`}>
      <tr>
        <th
          colSpan={14}
          scope="colgroup"
          className="font-display text-pirinc pt-5 pb-1 text-left text-lg font-medium italic"
        >
          {title}
        </th>
      </tr>
      {list.map((r) => (
        <tr key={r.category} className="border-b">
          <th scope="row" className="px-2 py-2 text-left font-normal whitespace-nowrap">
            {categoryLabel(r.category)}
          </th>
          {r.values.map((v, i) => cell(v, i, sign))}
          <td className="px-2 py-2 text-right font-medium whitespace-nowrap">
            {moneyShort(sign * r.total)}
          </td>
        </tr>
      ))}
    </tbody>
  );
  const sum = (xs: Kurus[]) => xs.reduce((a, b) => a + b, 0);
  const t = grid.totals;
  return (
    <section aria-label={l.yearTable} className="overflow-x-auto">
      <table
        className="w-full min-w-[1040px] border-collapse text-[15px]"
        data-testid="ledger-year"
      >
        <thead>
          <tr className="text-soluk border-b text-sm">
            <th scope="col" className="px-2 pb-2 text-left font-normal">
              {tt.common.category}
            </th>
            {grid.months.map((ym, i) => (
              <th
                key={ym}
                scope="col"
                className={cn(
                  "px-1.5 pb-2 text-right font-normal",
                  grid.kind[i] === "current" && "text-pirinc",
                )}
              >
                <button
                  type="button"
                  onClick={() => onPick(ym)}
                  className="cursor-pointer hover:underline focus-visible:outline-2"
                  aria-label={l.openMonth(monthTitle(ym))}
                >
                  {monthName(i + 1).slice(0, 3)}
                </button>
              </th>
            ))}
            <th scope="col" className="px-2 pb-2 text-right font-normal">
              {l.yearTotal}
            </th>
          </tr>
        </thead>
        {rows(grid.income, 1, tt.common.incomes, "income")}
        {rows(grid.expense, -1, tt.common.expenses, "expense")}
        <tfoot>
          <tr className="border-t-2 border-t-[var(--cizgi)]">
            <th scope="row" className="font-display px-2 pt-3 text-left text-lg font-medium">
              {l.net}
            </th>
            {t.net.map((v, i) =>
              cell(v, i, 1, cn("pt-3", v < 0 ? "text-muhur-acik" : v > 0 && "text-yosun")),
            )}
            <td
              className={cn(
                "px-2 pt-3 text-right font-bold whitespace-nowrap",
                sum(t.net) < 0 ? "text-muhur-acik" : "text-yosun",
              )}
            >
              {moneyShort(sum(t.net))}
            </td>
          </tr>
          <tr className="text-soluk text-sm">
            <th scope="row" className="px-2 py-1 text-left font-normal">
              {l.cumulative}
            </th>
            {t.cumulative.map((v, i) => cell(v, i, 1, v < 0 ? "text-muhur-acik" : undefined))}
            <td />
          </tr>
        </tfoot>
      </table>
      <p className="text-soluk mt-3 text-sm">{l.yearNote}</p>
    </section>
  );
}

/** Değişken bütçe yoksa Defter'den tek satırda yazılabilsin (Hesaplar → Ayarlar ile aynı alan). */
function VariableBudgetPrompt({ data, store, run }: Pick<Props, "data" | "store" | "run">) {
  const t = useT();
  const l = t.ledger;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-pirinc mt-1 cursor-pointer text-[15px] hover:underline focus-visible:outline-2"
        data-testid="variable-budget-open"
      >
        {l.budgetPrompt}
      </button>
    );
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const v = parseAmount(text);
    if (v === null) return toast.error(t.common.budgetHint);
    if (await run(() => store.saveConfig({ ...data.config, variableBudget: v }), l.budgetSaved))
      setOpen(false);
  };
  return (
    <form onSubmit={save} className="mt-2 flex items-center gap-2">
      <Input
        autoFocus
        inputMode="decimal"
        aria-label={l.budgetLabel}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={l.budgetPlaceholder}
        className="h-9 w-72"
      />
      <Button type="submit" variant="outline" className="h-9">
        {t.common.save}
      </Button>
    </form>
  );
}
