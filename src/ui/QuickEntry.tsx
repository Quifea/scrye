/**
 * Defter > Hızlı giriş: günlük harcamayı pencere açmadan yazma. Tutar, ödeme yolu (Nakit / Kart
 * / Kredi; hesabı olmayan yol gösterilmez), kategori, gün (Bugün / Dün / Başka gün) ve not.
 * Altında bugün/hafta/ay harcaması ve değişken bütçeye göre günlük pay. Hesaplar `ledger.ts`
 * (`dailySpending`) ve `payMethod.ts`'de.
 *
 * Üstte şablon çipleri (araştırma 12-14, Wallet): sabitlenenler (`scrye.yaml` `hizli_sablonlar:`,
 * ☆ ile eklenir) ve son 90 günde aynı not/tutar/kategori/yolla en az iki kez girilenler (öneri,
 * `quickTemplates.ts`). Çipe tek tık seçili güne kaydı yazar, geri alınabilir.
 */
import { useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Pin, Star, X } from "lucide-react";
import { addDays, type IsoDate } from "@/core";
import type { QuickTemplate, ScryeConfig, ScryeData, Transaction } from "@/storage";
import { cn } from "@/lib/utils";
import { t as dictOf } from "@/i18n";
import { useT } from "@/i18n/react";
import { dailySpending } from "./ledger";
import { AmountInput } from "./AmountInput";
import { currencyAffixes, currencySymbol, formatAmount } from "./currency";
import { filterAmountInput } from "./amountFilter";
import {
  MAX_AMOUNT,
  categoriesOf,
  money,
  moneyShort,
  newTransactionId,
  parseAmount,
} from "./model";
import type { Run } from "./useScrye";
import { DatePicker } from "./DatePicker";
import { accountForMethod, availableMethods, resolveMethod, type PayMethod } from "./payMethod";
import { Card, CardHead, CardTitle, Segmented } from "./ledgerUi";
import { PayMethodPicker } from "./PayMethodPicker";
import { suggestTemplates, templateKey, type TemplateLike } from "./quickTemplates";

interface Store {
  saveTransaction: (t: Transaction) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  saveConfig: (c: ScryeConfig) => Promise<void>;
}

/** Kapalıyken gösterilen kategori çipi sayısı. */
const CHIPS = 7;

type Day = "today" | "yesterday" | "other";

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

const LABEL = "text-soluk mt-3 mb-1.5 block text-xs font-bold";

export function QuickEntry({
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
  const d = t.defter2;
  const { prefix, symbol } = currencyAffixes();
  // Sıra açılışta bir kez belirlenir; her kayıttan sonra çipler yer değiştirmesin.
  const [cats] = useState(() => frequentCategories(data, today));
  const [allCats, setAllCats] = useState(false);
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState(cats[0] ?? "");
  const [note, setNote] = useState("");
  const [wantedMethod, setMethod] = useState<PayMethod | undefined>(undefined);
  // Hesaplar değişirse (silinen hesap) seçim geçersiz kalmasın: her çizimde çözülür.
  const method = resolveMethod(data, wantedMethod);
  // Hesabı olmayan ödeme yolu hiç gösterilmez (devre dışı da bırakılmaz).
  const available = availableMethods(data.accounts);
  const [day, setDay] = useState<Day>("today");
  const [otherDate, setOtherDate] = useState<IsoDate>(() => addDays(today, -2));
  const [error, setError] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const date = day === "today" ? today : day === "yesterday" ? addDays(today, -1) : otherDate;

  const shown = allCats ? cats : cats.slice(0, CHIPS);
  if (!allCats && category && !shown.includes(category) && cats.includes(category)) {
    shown.push(category);
  }
  const hiddenCount = cats.length - shown.length;

  const pinned = useMemo(() => data.config.quickTemplates ?? [], [data.config.quickTemplates]);
  const suggestions = useMemo(
    () => suggestTemplates(data.transactions, data.accounts, today, { exclude: pinned }),
    [data.transactions, data.accounts, today, pinned],
  );

  /** İşlemi yazar; "geri al"lı bildirim. */
  const write = async (tx: Transaction): Promise<boolean> => {
    const ok = await run(() => store.saveTransaction(tx));
    if (!ok) return false;
    toast.success(l.written(money(tx.amount), tx.category ?? ""), {
      action: {
        label: t.common.undo,
        onClick: () => void run(() => store.deleteTransaction(tx.id), t.common.undone),
      },
    });
    return true;
  };

  const newId = () => newTransactionId(date, new Set(data.transactions.map((x) => x.id)));

  const applyTemplate = async (tp: TemplateLike) => {
    if (data.readOnly) return;
    const tx: Transaction = {
      id: newId(),
      date,
      kind: "expense",
      amount: tp.amount,
      category: tp.category || undefined,
      accountId: tp.method ? accountForMethod(data.accounts, tp.method) : undefined,
      note: tp.name,
    };
    if (await write(tx)) setDay("today");
  };

  const saveTemplates = (next: QuickTemplate[], done: string) =>
    run(() => store.saveConfig({ ...data.config, quickTemplates: next }), done);

  const pin = async (tp: TemplateLike) => {
    if (pinned.some((p) => templateKey(p) === templateKey(tp))) {
      toast.info(d.templateExists(tp.name));
      return;
    }
    const next: QuickTemplate = { name: tp.name, amount: tp.amount };
    if (tp.category) next.category = tp.category;
    if (tp.method) next.method = tp.method;
    await saveTemplates([...pinned, next], d.templatePinned(tp.name));
  };

  const pinCurrent = () => {
    const value = parseAmount(amount);
    const name = note.trim() || category;
    if (value === null || !name) {
      toast.error(d.templateNeedsName);
      return;
    }
    void pin({ name, amount: value, category: category || undefined, method });
  };

  const unpin = (tp: QuickTemplate) =>
    void saveTemplates(
      pinned.filter((p) => templateKey(p) !== templateKey(tp)),
      d.templateRemoved(tp.name),
    );

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const value = parseAmount(amount);
    if (value === null) {
      setError(
        parseAmount(amount.replace(/\d{4,}$/, "1")) !== null &&
          amount.replace(/\D/g, "").length > 11
          ? l.tooBig(formatAmount(MAX_AMOUNT))
          : l.quickHint,
      );
      amountRef.current?.focus();
      return;
    }
    setError(null);
    const tx: Transaction = {
      id: newId(),
      date,
      kind: "expense",
      amount: value,
      category: category || undefined,
      accountId: method ? accountForMethod(data.accounts, method) : undefined,
      note: note.trim() || undefined,
    };
    if (!(await write(tx))) return;
    setAmount("");
    setNote("");
    setDay("today"); // Dün ya da başka gün yalnız bu kayıt için.
    amountRef.current?.focus();
  };

  const chip = (on: boolean) =>
    cn(
      "cursor-pointer rounded-full border px-3 py-1 text-[12.5px] font-semibold transition-colors focus-visible:outline-2",
      on
        ? "bg-pirinc/12 text-pirinc border-transparent"
        : "text-soluk hover:text-foreground hover:bg-yuzey-2",
    );

  return (
    <Card aria-label={d.quickTitle}>
      <form onSubmit={submit} aria-label={l.writeExpense} data-testid="quick-entry">
        <CardHead>
          <CardTitle>{d.quickTitle}</CardTitle>
          <Segmented<Day>
            value={day}
            onChange={setDay}
            label={l.day}
            size="sm"
            options={[
              { value: "today", label: l.today },
              { value: "yesterday", label: l.yesterday },
              { value: "other", label: l.otherDay },
            ]}
          />
        </CardHead>

        {(pinned.length > 0 || suggestions.length > 0) && (
          <div
            className="mb-3 flex flex-wrap gap-1.5"
            role="group"
            aria-label={d.templates}
            data-testid="quick-templates"
          >
            {pinned.map((tp) => (
              <TemplateChip
                key={templateKey(tp)}
                template={tp}
                disabled={data.readOnly}
                onUse={() => void applyTemplate(tp)}
                side={{ icon: X, label: d.templateRemove(tp.name), onClick: () => unpin(tp) }}
              />
            ))}
            {suggestions.map((tp) => (
              <TemplateChip
                key={templateKey(tp)}
                template={tp}
                suggested
                disabled={data.readOnly}
                onUse={() => void applyTemplate(tp)}
                side={{
                  icon: Pin,
                  label: d.templatePinSuggestion(tp.name),
                  onClick: () => void pin(tp),
                }}
              />
            ))}
          </div>
        )}

        <label
          htmlFor="quick-amount"
          className={cn(
            "bg-yuzey-2 focus-within:border-pirinc mt-1 flex cursor-text items-baseline gap-1.5 rounded-lg border px-3.5 py-3 transition-colors",
            error && "border-muhur",
          )}
        >
          <span className="sr-only">{d.amount}</span>
          <input
            id="quick-amount"
            ref={amountRef}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(filterAmountInput(e.target.value))}
            placeholder="0"
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            className="placeholder:text-soluk-2 w-full min-w-0 bg-transparent text-[26px] leading-tight font-bold tracking-[-0.02em] outline-none focus-visible:outline-none"
            data-testid="quick-amount"
          />
          <span className={cn("text-soluk-2 text-[22px] font-semibold", prefix && "order-first")}>
            {symbol}
          </span>
        </label>
        {error && <p className="text-muhur-acik mt-1.5 mb-0 text-sm">{error}</p>}

        {day === "other" && (
          <div className="mt-3">
            <span className={cn(LABEL, "mt-0")}>{d.when}</span>
            <DatePicker
              label={t.common.date}
              value={otherDate}
              onChange={setOtherDate}
              max={today}
              today={today}
              className="h-10 w-full rounded-full"
              data-testid="quick-date"
            />
          </div>
        )}

        {available.length > 1 && method && (
          <>
            <span className={LABEL}>{d.how}</span>
            <PayMethodPicker
              methods={available}
              value={method}
              onChange={setMethod}
              label={d.how}
              full
              data-testid="quick-method"
            />
          </>
        )}

        <span className={LABEL}>{d.category}</span>
        <div
          className="flex flex-wrap gap-1.5"
          role="radiogroup"
          aria-label={t.common.category}
          data-testid="quick-categories"
        >
          {shown.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={category === c}
              onClick={() => setCategory(c)}
              className={chip(category === c)}
            >
              {c}
            </button>
          ))}
          {(hiddenCount > 0 || allCats) && cats.length > CHIPS && (
            <button
              type="button"
              onClick={() => setAllCats(!allCats)}
              aria-expanded={allCats}
              aria-label={allCats ? d.fewerCategories : d.moreCategoriesLabel}
              className={chip(false)}
            >
              {allCats ? d.fewerCategories : d.moreCategories(hiddenCount)}
            </button>
          )}
        </div>

        <div className="mt-4 flex gap-2">
          <input
            aria-label={t.common.note}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={d.notePlaceholder}
            className="placeholder:text-soluk h-10 min-w-0 flex-1 rounded-full border bg-transparent px-4 text-[13.5px] font-semibold outline-none focus-visible:border-pirinc focus-visible:outline-none"
            data-testid="quick-note"
          />
          <button
            type="button"
            onClick={pinCurrent}
            disabled={data.readOnly}
            aria-label={d.templatePin}
            title={`${d.templatePin}. ${d.templatesEmpty}`}
            className="text-soluk hover:text-pirinc hover:bg-yuzey-2 grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="quick-pin"
          >
            <Star className="size-4" aria-hidden />
          </button>
          <button
            type="submit"
            disabled={data.readOnly}
            className="bg-pirinc text-vurgu-yazi h-10 flex-1 cursor-pointer rounded-full px-5 text-sm font-bold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="quick-save"
          >
            {d.save}
          </button>
        </div>
      </form>
      <SpendingLine data={data} today={today} store={store} run={run} />
    </Card>
  );
}

/**
 * Şablon çipi: gövdeye tık kaydı yazar; sağdaki küçük düğme (sabitlenmişte ×, öneride iğne)
 * üzerine gelince ya da odakta görünür. Öneri kesik kenarlıdır.
 */
function TemplateChip({
  template,
  suggested,
  disabled,
  onUse,
  side,
}: {
  template: TemplateLike;
  suggested?: boolean;
  disabled?: boolean;
  onUse: () => void;
  side: { icon: typeof X; label: string; onClick: () => void };
}) {
  const d = useT().defter2;
  const amount = moneyShort(template.amount);
  const Side = side.icon;
  return (
    <span
      className={cn(
        "group/chip inline-flex items-center rounded-full border text-[12.5px] font-semibold transition-colors",
        suggested
          ? "text-soluk border-dashed hover:text-foreground"
          : "bg-yuzey-2 text-foreground border-transparent",
      )}
      data-testid={suggested ? "quick-template-suggested" : "quick-template"}
    >
      <button
        type="button"
        onClick={onUse}
        disabled={disabled}
        aria-label={d.templateUse(template.name, amount)}
        title={suggested ? d.templateSuggested : undefined}
        className="hover:text-pirinc cursor-pointer rounded-full py-1 pr-1.5 pl-3 focus-visible:outline-2 disabled:cursor-not-allowed"
      >
        {d.templateChip(template.name, amount)}
      </button>
      <button
        type="button"
        onClick={side.onClick}
        disabled={disabled}
        aria-label={side.label}
        title={side.label}
        className="hover:text-pirinc mr-1 grid size-5 cursor-pointer place-items-center rounded-full opacity-0 transition-opacity group-focus-within/chip:opacity-100 group-hover/chip:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 disabled:hidden"
      >
        <Side className="size-3" aria-hidden />
      </button>
    </span>
  );
}

/** Bugün / hafta / ay harcaması ve değişken bütçeye göre günlük pay (ya da bütçe sorusu). */
function SpendingLine({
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
  const d = t.defter2;
  const s = dailySpending(data, today);
  return (
    <div className="text-soluk mt-4 border-t pt-3 text-[12.5px]" data-testid="today">
      <p className="m-0">
        {d.todaySpent(moneyShort(s.today), moneyShort(s.week), moneyShort(s.month))}
        {s.installmentsThisMonth > 0 && l.installmentsElsewhere}
      </p>
      {s.allowance !== undefined ? (
        <p className="m-0 mt-0.5">
          {s.allowance > 0 ? d.allowance(moneyShort(s.allowance)) : l.budgetGone}
        </p>
      ) : (
        !data.readOnly && <VariableBudgetPrompt data={data} store={store} run={run} />
      )}
    </div>
  );
}

/** Değişken bütçe yoksa Defter'den tek satırda yazılabilsin (Hesaplar → Ayarlar ile aynı alan). */
function VariableBudgetPrompt({ data, store, run }: { data: ScryeData; store: Store; run: Run }) {
  const t = useT();
  const l = t.ledger;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-pirinc mt-1 cursor-pointer text-left text-[12.5px] font-semibold hover:underline focus-visible:outline-2"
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
      <AmountInput
        wrapperClassName="flex-1"
        autoFocus
        aria-label={l.budgetLabel}
        value={text}
        onChange={(e) => setText(filterAmountInput(e.target.value))}
        placeholder={l.budgetPlaceholder(currencySymbol())}
        placeholderIncludesCurrency
        className="text-foreground placeholder:text-soluk h-9 rounded-full bg-transparent text-[13px] md:text-[13px]"
      />
      <button
        type="submit"
        className="text-foreground hover:bg-yuzey-2 h-9 cursor-pointer rounded-full border px-4 text-[13px] font-semibold"
      >
        {t.common.save}
      </button>
    </form>
  );
}
