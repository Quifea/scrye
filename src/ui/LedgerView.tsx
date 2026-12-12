/**
 * Defter: günlük harcamayı pencere açmadan yazma, bugün/hafta/ay toplamı, aylık kategori
 * tablosu (gerçekleşen, bekleyen, bütçe) ve 12 aylık yıl tablosu. Hesaplar `ledger.ts`'de.
 */
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { X } from "lucide-react";
import type { IsoDate, Kurus } from "@/core";
import { addDays } from "@/core";
import type { ScryeConfig, ScryeData, Transaction } from "@/storage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import {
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
  MONTHS,
  monthTitle,
  newTransactionId,
  parseAmount,
  shiftMonth,
} from "./model";
import type { Run } from "./useScrye";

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
}

type Mode = "month" | "year";

export function LedgerView({ data, today, store, run, onEditTx }: Props) {
  const [mode, setMode] = useState<Mode>("month");
  const [month, setMonth] = useState(today.slice(0, 7));
  const year = Number(month.slice(0, 4));

  return (
    <div className="max-w-6xl px-8 pt-7 pb-12" data-testid="ledger">
      <div className="mb-6 flex flex-wrap items-baseline gap-4">
        <h1 className="font-display text-[44px] leading-none font-medium">Defter</h1>
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          <ToggleGroup
            value={[mode]}
            onValueChange={(v: string[]) => v[0] && setMode(v[0] as Mode)}
            variant="outline"
            aria-label="Görünüm"
            data-testid="ledger-mode"
          >
            <ToggleGroupItem value="month">Ay</ToggleGroupItem>
            <ToggleGroupItem value="year">Yıl</ToggleGroupItem>
          </ToggleGroup>
          <Button
            variant="outline"
            onClick={() => setMonth(shiftMonth(month, mode === "year" ? -12 : -1))}
            aria-label={mode === "year" ? "Önceki yıl" : "Önceki ay"}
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
            aria-label={mode === "year" ? "Sonraki yıl" : "Sonraki ay"}
          >
            ›
          </Button>
        </div>
      </div>

      <QuickEntry data={data} today={today} store={store} run={run} />
      <Today data={data} today={today} store={store} run={run} onEditTx={onEditTx} />

      {mode === "month" ? (
        <MonthTable
          data={data}
          ledger={monthLedger(data, month, today)}
          month={month}
          today={today}
          store={store}
          run={run}
          onEditTx={onEditTx}
        />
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
  // Hiç geçmiş yoksa günlük harcamaya en yakın olanlar önce.
  const daily = ["Market", "Yeme-içme", "Ulaşım", "Eğlence", "Giyim"];
  const rank = (c: string) => (daily.includes(c) ? daily.indexOf(c) : daily.length);
  // Planlı kalemlere ait türler (kart, fatura, abonelik) günlük girişte sona.
  const late = ["Kart", "Fatura", "Abonelik"];
  const all = categoriesOf(data).filter((c) => c !== "Maaş");
  return [...all].sort(
    (a, b) =>
      Number(late.includes(a)) - Number(late.includes(b)) ||
      (count.get(b) ?? 0) - (count.get(a) ?? 0) ||
      rank(a) - rank(b),
  );
}

function defaultAccount(data: ScryeData): string {
  const last = [...data.transactions]
    .filter((t) => t.kind === "expense" && !t.itemId && t.accountId)
    .sort((a, b) => b.date.localeCompare(a.date))[0]?.accountId;
  return last ?? data.accounts.find((a) => a.type === "cash")?.id ?? data.accounts[0]?.id ?? "";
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
  // Sıra açılışta bir kez belirlenir; her kayıttan sonra çipler yer değiştirmesin.
  const [cats] = useState(() => frequentCategories(data, today));
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState(cats[0] ?? "");
  const [note, setNote] = useState("");
  const [account, setAccount] = useState(() => defaultAccount(data));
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
          ? "Tutar en çok 999.999.999,99 ₺ olabilir."
          : "Tutarı 85 ya da 1.250,50 gibi yaz.",
      );
      amountRef.current?.focus();
      return;
    }
    setError(null);
    const tx: Transaction = {
      id: newTransactionId(date, new Set(data.transactions.map((t) => t.id))),
      date,
      kind: "expense",
      amount: value,
      category: category || undefined,
      accountId: account || undefined,
      note: note.trim() || undefined,
    };
    const ok = await run(() => store.saveTransaction(tx));
    if (!ok) return;
    toast.success(`Deftere yazıldı: ${money(value)}${category ? `, ${category}` : ""}`, {
      action: {
        label: "Geri al",
        onClick: () => void run(() => store.deleteTransaction(tx.id), "Geri alındı."),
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
      aria-label="Harcama yaz"
      data-testid="quick-entry"
    >
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="quick-amount" className="font-display text-soluk text-xl italic">
          {day === "today" ? "Bugün" : day === "yesterday" ? "Dün" : "O gün"}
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
            className="font-display h-11 w-40 pr-8 text-right text-2xl"
            data-testid="quick-amount"
          />
          <span className="text-soluk pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-lg">
            ₺
          </span>
        </div>
        <Input
          aria-label="Not"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="ne için? (isteğe bağlı)"
          className="h-11 min-w-48 flex-1"
          data-testid="quick-note"
        />
        {data.accounts.length > 1 && (
          <Select value={account} onValueChange={(v) => setAccount(String(v ?? ""))}>
            <SelectTrigger aria-label="Hesap" className="h-11 w-44">
              <SelectValue placeholder="Hesap">
                {(v: string) => data.accounts.find((a) => a.id === v)?.name ?? "Hesap"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {data.accounts.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <ToggleGroup
          value={[day]}
          onValueChange={(v: string[]) => v[0] && setDay(v[0] as "today" | "yesterday" | "other")}
          variant="outline"
          aria-label="Gün"
        >
          <ToggleGroupItem value="today">Bugün</ToggleGroupItem>
          <ToggleGroupItem value="yesterday">Dün</ToggleGroupItem>
          <ToggleGroupItem value="other">Başka gün</ToggleGroupItem>
        </ToggleGroup>
        {day === "other" && (
          <Input
            type="date"
            aria-label="Tarih"
            value={otherDate}
            max={today}
            onChange={(e) => e.target.value && setOtherDate(e.target.value)}
            className="h-11 w-40"
          />
        )}
        <Button type="submit" className="h-11" disabled={data.readOnly} data-testid="quick-save">
          Deftere yaz
        </Button>
      </div>
      <div
        className="mt-3 flex flex-wrap gap-1.5"
        role="radiogroup"
        aria-label="Kategori"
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
  const d = dailySpending(data, today);
  const parts = [`Bugün ${moneyShort(d.today)}`, `bu hafta ${moneyShort(d.week)}`];
  return (
    <section className="mt-5 mb-10" aria-label="Bugünün harcaması" data-testid="today">
      <p className="font-display text-[21px] leading-snug">
        {parts.join(", ")}, bu ay {moneyShort(d.month)} harcadın.
        {d.installmentsThisMonth > 0 && (
          <span className="text-soluk"> Taksitli alımlar Düzenli sayfasında.</span>
        )}
        {d.allowance !== undefined && (
          <span className="text-soluk">
            {" "}
            {d.allowance > 0
              ? `Bütçene göre ay sonuna kadar günde ${moneyShort(d.allowance)} harcayabilirsin.`
              : "Bu ayın değişken bütçesi bitti."}
          </span>
        )}
      </p>
      {d.allowance === undefined && !data.readOnly && (
        <VariableBudgetPrompt data={data} store={store} run={run} />
      )}
      {d.todayList.length > 0 && (
        <ul className="m-0 mt-3 flex list-none flex-wrap gap-2 p-0" data-testid="today-list">
          {d.todayList.map((t) => (
            <li
              key={t.id}
              className="flex items-center gap-1 rounded-sm border py-0.5 pr-1 pl-2.5 text-sm"
            >
              <button
                type="button"
                className="cursor-pointer hover:underline"
                onClick={() => onEditTx(t)}
              >
                {t.note || t.category || "Harcama"} {moneyShort(t.amount)}
                {t.installments && t.installments > 1 ? `, ${t.installments} taksit` : ""}
              </button>
              <button
                type="button"
                aria-label={`${t.note || t.category || "Harcama"} kaydını sil`}
                className="text-soluk hover:text-foreground grid size-5 cursor-pointer place-items-center rounded-sm"
                onClick={async () => {
                  if (!(await run(() => store.deleteTransaction(t.id)))) return;
                  toast.success(`Silindi: ${t.note || t.category || "Harcama"}`, {
                    action: {
                      label: "Geri al",
                      onClick: () => void run(() => store.saveTransaction(t), "Geri alındı."),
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
}: {
  data: ScryeData;
  ledger: MonthLedger;
  month: string;
  today: IsoDate;
  store: Store;
  run: Run;
  onEditTx: (t: Transaction) => void;
}) {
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
      value === null
        ? `${category} sınırı kaldırıldı.`
        : `${category} için aylık sınır kaydedildi.`,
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
            {kind === "income" ? "Bu ay gelir yok." : "Bu ay gider yok."}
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
    <section aria-label="Aylık tablo">
      <table className="w-full border-collapse text-[16px]" data-testid="ledger-month">
        <thead>
          <tr className="text-soluk border-b text-left text-sm">
            <th scope="col" className="px-2 pb-2 font-normal">
              Kategori
            </th>
            <th scope="col" className="w-36 px-2 pb-2 text-right font-normal">
              Gerçekleşen
            </th>
            <th scope="col" className="w-36 px-2 pb-2 text-right font-normal">
              {month < today.slice(0, 7) ? "Ödenmedi" : "Bekleyen"}
            </th>
            <th scope="col" className="w-36 px-2 pb-2 text-right font-normal">
              Ay toplamı
            </th>
            <th scope="col" className="w-52 px-2 pb-2 text-right font-normal">
              Aylık sınır
            </th>
          </tr>
        </thead>
        {section("income", ledger.income, "Gelirler")}
        {section("expense", ledger.expense, "Giderler")}
        <tfoot className="font-display text-lg">
          <tr className="border-t-2 border-t-[var(--cizgi)]">
            <th scope="row" className="px-2 pt-4 text-left font-medium">
              Net
            </th>
            <NetCell value={t.net.actual} />
            <NetCell value={t.net.pending} />
            <NetCell value={t.net.expected} strong />
            <td />
          </tr>
          <tr className="text-soluk font-sans text-sm">
            <td colSpan={5} className="px-2 pt-1">
              Gelir {moneyShort(t.income.expected)}, gider {moneyShort(t.expense.expected)}.
              {month < today.slice(0, 7)
                ? "Ödenmedi sütunu, o ay ödendi ya da geldi diye işaretlenmemiş planlı kalemlerdir."
                : "Bekleyen sütunu henüz ödenmemiş ya da gelmemiş planlı kalemlerdir."}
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
            <span className="text-[17px]">{row.category}</span>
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
          title={past && row.pending ? "Geçmiş ayda ödendi işaretlenmemiş planlı kalem" : undefined}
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
                Bu ay bu kategoride kayıtlı işlem yok
                {row.pending > 0 && row.items.length > 0
                  ? `; ${past ? "işaretlenmemiş" : "bekleyen"} planlı kalemler: ${row.items.join(", ")}.`
                  : "."}
              </p>
            ) : (
              <ul className="m-0 list-none p-0 text-sm">
                {entries.map(({ tx: t, date, amount, part }) => (
                  <li key={`${t.id}:${part ?? ""}`}>
                    <button
                      type="button"
                      onClick={() => onEditTx(t)}
                      className="flex w-full cursor-pointer items-baseline gap-2 py-1 text-left hover:underline"
                    >
                      <span className="text-soluk w-16">{dayMonth(date)}</span>
                      <span>{t.note || row.category}</span>
                      {part && (
                        <span className="text-soluk">
                          taksit {part}, toplam {moneyShort(t.amount)}
                        </span>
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
      toast.error("Sınırı 4000 ya da 4.000,00 gibi yaz.");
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
        aria-label={`${row.category} aylık sınırı`}
        type={amountsHidden() ? "password" : "text"}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === "Enter") void commit();
          if (e.key === "Escape") setEditing(false);
        }}
        placeholder="boş = sınır yok"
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
        aria-label={`${row.category} için aylık sınır koy`}
      >
        sınır koy
      </button>
    );
  const ratio = Math.min(1, row.expected / Math.max(1, row.budget));
  const left = row.budget - row.expected;
  return (
    <button
      type="button"
      onClick={start}
      className="ml-auto grid w-44 cursor-pointer gap-1 text-right focus-visible:outline-2"
      aria-label={`${row.category} aylık sınırını değiştir`}
      data-testid="budget-cell"
    >
      <span className="text-sm">
        {moneyShort(row.budget)}
        <span className={cn("ml-1.5", left < 0 ? "text-muhur-acik" : "text-soluk")}>
          {left < 0 ? `${moneyShort(-left)} aştı` : `${moneyShort(left)} kaldı`}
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
            {r.category}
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
    <section aria-label="Yıl tablosu" className="overflow-x-auto">
      <table
        className="w-full min-w-[1040px] border-collapse text-[15px]"
        data-testid="ledger-year"
      >
        <thead>
          <tr className="text-soluk border-b text-sm">
            <th scope="col" className="px-2 pb-2 text-left font-normal">
              Kategori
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
                  aria-label={`${monthTitle(ym)} tablosunu aç`}
                >
                  {MONTHS[i]!.slice(0, 3)}
                </button>
              </th>
            ))}
            <th scope="col" className="px-2 pb-2 text-right font-normal">
              Yıl
            </th>
          </tr>
        </thead>
        {rows(grid.income, 1, "Gelirler", "income")}
        {rows(grid.expense, -1, "Giderler", "expense")}
        <tfoot>
          <tr className="border-t-2 border-t-[var(--cizgi)]">
            <th scope="row" className="font-display px-2 pt-3 text-left text-lg font-medium">
              Net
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
              Yıl içi toplam
            </th>
            {t.cumulative.map((v, i) => cell(v, i, 1, v < 0 ? "text-muhur-acik" : undefined))}
            <td />
          </tr>
        </tfoot>
      </table>
      <p className="text-soluk mt-3 text-sm">
        Geçen aylar gerçekleşen, bu ay ve sonrası planlı kalemlerle beklenen tutardır (eğik yazı).
        Değişken harcama tahmini dahil değil. Bir aya tıklayınca o ayın tablosu açılır.
      </p>
    </section>
  );
}

/** Değişken bütçe yoksa Defter'den tek satırda yazılabilsin (Hesaplar → Ayarlar ile aynı alan). */
function VariableBudgetPrompt({ data, store, run }: Pick<Props, "data" | "store" | "run">) {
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
        Aylık harcama bütçeni yaz, günde ne kadar harcayabileceğini göstereyim
      </button>
    );
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const v = parseAmount(text);
    if (v === null) return toast.error("Bütçeyi 6000 ya da 6.000,00 gibi yaz.");
    if (
      await run(
        () => store.saveConfig({ ...data.config, variableBudget: v }),
        "Aylık harcama bütçesi kaydedildi.",
      )
    )
      setOpen(false);
  };
  return (
    <form onSubmit={save} className="mt-2 flex items-center gap-2">
      <Input
        autoFocus
        inputMode="decimal"
        aria-label="Aylık harcama bütçesi"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Market, yemek, ulaşım için ayda… ₺"
        className="h-9 w-72"
      />
      <Button type="submit" variant="outline" className="h-9">
        Kaydet
      </Button>
    </form>
  );
}
