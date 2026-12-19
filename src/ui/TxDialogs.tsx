/**
 * İşlem pencereleri: serbest harcama/gelir ekleme ve düzenleme, planlı kalemi "ödendi" işaretleme.
 * Ödeme yolu yalnız Nakit / Kart / Kredi (`PayMethodField`); hesap adı seçilmez.
 */
import { useState, type FormEvent, type ReactNode } from "react";
import { chargeSchedule, type ForecastEvent, type IsoDate, type ItemKind } from "@/core";
import type { ScryeData, Transaction } from "@/storage";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  amountInput,
  amountsHidden,
  cardCycleOf,
  categoriesOf,
  dayMonth,
  money,
  newTransactionId,
  parseAmount,
  paymentFor,
} from "./model";
import { useT } from "@/i18n/react";
import { AmountInput } from "./AmountInput";
import { currencySymbol } from "./currency";
import { filterAmountInput } from "./amountFilter";
import { DatePicker } from "./DatePicker";
import { initialAccount } from "./payMethod";
import { PayMethodField } from "./PayMethodPicker";

const INSTALLMENT_CHOICES = [1, 2, 3, 4, 5, 6, 9, 12, 18, 24];

export type TxDraft =
  | { mode: "new"; kind: ItemKind; date: IsoDate }
  | { mode: "edit"; tx: Transaction }
  | { mode: "pay"; event: ForecastEvent };

interface Props {
  draft: TxDraft | null;
  data: ScryeData;
  today: IsoDate;
  onClose: () => void;
  onSave: (tx: Transaction, done: string) => Promise<boolean>;
  onDelete: (tx: Transaction) => Promise<boolean>;
}

export function TxDialog({ draft, data, today, onClose, onSave, onDelete }: Props) {
  return (
    <Dialog open={draft !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        {draft && (
          <TxForm
            key={
              draft.mode === "edit"
                ? draft.tx.id
                : draft.mode === "pay"
                  ? draft.event.itemId + draft.event.nominal
                  : "new"
            }
            draft={draft}
            data={data}
            today={today}
            onClose={onClose}
            onSave={onSave}
            onDelete={onDelete}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function TxForm({ draft, data, today, onClose, onSave, onDelete }: Props & { draft: TxDraft }) {
  const t = useT();
  const base: Transaction =
    draft.mode === "edit"
      ? draft.tx
      : draft.mode === "pay"
        ? paymentFor(draft.event, data, today, new Set(data.transactions.map((t) => t.id)))
        : {
            id: newTransactionId(draft.date, new Set(data.transactions.map((t) => t.id))),
            date: draft.date,
            kind: draft.kind,
            amount: 0,
            accountId: initialAccount(data, draft.kind),
          };
  const [kind, setKind] = useState<ItemKind>(base.kind);
  const [amount, setAmount] = useState(base.amount ? amountInput(base.amount) : "");
  const [date, setDate] = useState<IsoDate>(base.date);
  const [category, setCategory] = useState(base.category ?? "");
  const [account, setAccount] = useState(base.accountId ?? "");
  const [note, setNote] = useState(base.note ?? "");
  const [installments, setInstallments] = useState(base.installments ?? 1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** Yeni kayıtta yol elle seçilmediyse tür değişince yeni türün varsayılan yoluna geçer. */
  const changeKind = (next: ItemKind) => {
    if (account === (initialAccount(data, kind) ?? ""))
      setAccount(initialAccount(data, next) ?? "");
    setKind(next);
  };

  const linked = base.itemId ? data.items.find((i) => i.id === base.itemId) : undefined;
  const card = data.accounts.find((a) => a.id === account && a.type === "card");
  const cycle = card ? cardCycleOf(card) : undefined;
  // Taksit yalnız kesim/son ödeme günü yazılmış kartta anlamlı.
  const canSplit = cycle !== undefined && kind === "expense" && !base.itemId;
  const parsed = parseAmount(amount);
  const schedule =
    cycle && /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? chargeSchedule(cycle, {
          id: base.id,
          name: "",
          date,
          amount: parsed ?? 0,
          installments: canSplit ? installments : 1,
        })
      : [];
  const title =
    draft.mode === "pay"
      ? t.tx.payTitle(draft.event.name, draft.event.kind === "income")
      : draft.mode === "edit"
        ? t.tx.editTitle
        : kind === "income"
          ? t.tx.addIncome
          : t.tx.addExpense;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = parseAmount(amount);
    if (value === null) return setError(t.common.amountHint);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError(t.tx.pickDate);
    setBusy(true);
    const tx: Transaction = {
      ...base,
      kind,
      amount: value,
      date,
      category: category || undefined,
      accountId: account || undefined,
      note: note.trim() || undefined,
      installments: canSplit && installments > 1 ? installments : undefined,
    };
    const done =
      draft.mode === "pay"
        ? t.tx.paidDone(draft.event.name, kind === "income")
        : draft.mode === "edit"
          ? t.tx.savedDone
          : t.tx.addedDone(kind === "income", money(value));
    const ok = await onSave(tx, done);
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <form onSubmit={submit} className="grid gap-4" data-testid="tx-form">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {draft.mode === "pay"
            ? draft.event.date > today
              ? t.earlyPay.description(
                  money(Math.abs(draft.event.amount)),
                  dayMonth(draft.event.date),
                  draft.event.kind === "income",
                )
              : t.tx.payDescription(
                  money(Math.abs(draft.event.amount)),
                  dayMonth(draft.event.nominal),
                )
            : linked
              ? t.tx.linkedDescription(linked.name, dayMonth(base.planned ?? base.date))
              : t.tx.freeDescription}
        </DialogDescription>
      </DialogHeader>

      {draft.mode === "new" && (
        <ToggleGroup
          value={[kind]}
          onValueChange={(v: string[]) => v[0] && changeKind(v[0] as ItemKind)}
          variant="outline"
          aria-label={t.common.kind}
          className="w-full"
        >
          <ToggleGroupItem value="expense" className={cn("flex-1", KIND_ON.expense)}>
            {t.common.spending}
          </ToggleGroupItem>
          <ToggleGroupItem value="income" className={cn("flex-1", KIND_ON.income)}>
            {t.common.income}
          </ToggleGroupItem>
        </ToggleGroup>
      )}

      <div className="grid grid-cols-[1fr_auto] gap-3">
        <Field label={t.common.amount(currencySymbol())} id="tx-amount">
          <AmountInput
            id="tx-amount"
            type={amountsHidden() ? "password" : "text"}
            value={amount}
            onChange={(e) => setAmount(filterAmountInput(e.target.value))}
            placeholder={t.common.amountPlaceholder}
            autoFocus
            aria-invalid={error ? true : undefined}
            className="h-12 text-xl font-bold tracking-tight md:text-xl"
            data-testid="tx-amount"
          />
        </Field>
        {/* İleri tarih serbest: planlı bir günü önceden yazmak da işlem kaydıdır. */}
        <Field label={t.common.date} id="tx-date">
          <DatePicker
            id="tx-date"
            label={t.common.date}
            value={date}
            onChange={setDate}
            today={today}
            className={cn(DATE_FIELD, "h-12 min-w-44")}
            data-testid="tx-date"
          />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label={t.common.category} id="tx-category">
          <Select value={category} onValueChange={(v) => setCategory(String(v ?? ""))}>
            <SelectTrigger id="tx-category" className="w-full">
              <SelectValue placeholder={t.common.choose} />
            </SelectTrigger>
            <SelectContent>
              {categoriesOf(data).map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <PayMethodField
          accounts={data.accounts}
          accountId={account || undefined}
          onChange={(id) => setAccount(id ?? "")}
          income={kind === "income"}
          id="tx-method"
          data-testid="tx-method"
        />
      </div>

      {canSplit && (
        <Field label={t.tx.installment} id="tx-installments">
          <Select
            value={String(installments)}
            onValueChange={(v) => setInstallments(Number(v ?? 1))}
          >
            <SelectTrigger id="tx-installments" className="w-full" data-testid="tx-installments">
              <SelectValue>
                {(v: string) =>
                  v === "1" ? t.common.singlePayment : t.common.installments(Number(v))
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {INSTALLMENT_CHOICES.map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n === 1 ? t.common.singlePayment : t.common.installments(n)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
      {card && schedule[0] && (
        <p
          className="bg-foreground/3 text-soluk -mt-1 rounded-lg px-3 py-2 text-[13px] leading-relaxed"
          data-testid="tx-statement"
        >
          {cycle!.statementDay
            ? schedule.length > 1
              ? t.tx.scheduleMany(
                  dayMonth(schedule[0].statement.due),
                  dayMonth(schedule[schedule.length - 1]!.statement.due),
                  schedule[schedule.length - 1]!.statement.due.slice(0, 4),
                  money(schedule[0].amount),
                )
              : t.tx.scheduleOne(
                  dayMonth(schedule[0].statement.closing),
                  dayMonth(schedule[0].statement.due),
                )
            : null}
        </p>
      )}

      <Field label={t.common.note} id="tx-note">
        <Input
          id="tx-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t.common.optional}
          data-testid="tx-note"
        />
      </Field>

      {error && (
        <p className="text-muhur-acik text-sm" role="alert">
          {error}
        </p>
      )}

      <DialogFooter>
        {draft.mode === "edit" && (
          <Button
            type="button"
            variant="ghost"
            className="text-muhur-acik hover:bg-muhur/10 hover:text-muhur-acik sm:mr-auto"
            onClick={async () => (await onDelete(draft.tx)) && onClose()}
          >
            {t.common.delete}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onClose}>
          {t.common.cancel}
        </Button>
        <Button type="submit" disabled={busy} data-testid="tx-submit">
          {draft.mode === "pay" ? t.tx.mark : draft.mode === "edit" ? t.common.save : t.common.add}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Tarih seçicinin düğmesini metin kutularıyla aynı görünüme getirir (iç yüzey, ince çizgi).
 * `DatePicker`'ın `className`'ine verilir; bileşenin kendisine dokunmaz.
 */
export const DATE_FIELD =
  "h-10 w-full justify-start rounded-lg border-input bg-foreground/4 px-3 text-[15px] md:text-sm hover:bg-foreground/6 data-popup-open:border-ring data-popup-open:bg-transparent focus-visible:ring-ring/25";

/** Gider/gelir bölmeli seçicisinde seçili bölmenin rengi: gider eksi, gelir artı tonunda. */
export const KIND_ON = {
  expense: "data-[pressed]:bg-muhur/14 data-[pressed]:text-muhur-acik data-[pressed]:shadow-none",
  income: "data-[pressed]:bg-yosun/14 data-[pressed]:text-yosun data-[pressed]:shadow-none",
} as const;

export function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}
