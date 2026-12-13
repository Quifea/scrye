/**
 * İşlem pencereleri: serbest harcama/gelir ekleme ve düzenleme, planlı kalemi "ödendi" işaretleme.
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
import {
  amountInput,
  amountsHidden,
  cardCycleOf,
  categoriesOf,
  dayMonth,
  money,
  newTransactionId,
  parseAmount,
} from "./model";
import { useT } from "@/i18n/react";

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

/** Ödeme işaretlerken işlem tarihi: geçmişteyse kendi günü, gelecekteyse bugün. */
export function payDate(event: ForecastEvent, today: IsoDate): IsoDate {
  return event.date < today ? event.date : today;
}

export function paymentFor(
  event: ForecastEvent,
  data: ScryeData,
  today: IsoDate,
  taken: Set<string>,
): Transaction {
  const item = data.items.find((i) => i.id === event.itemId);
  const date = payDate(event, today);
  const id = newTransactionId(date, taken);
  taken.add(id);
  return {
    id,
    date,
    kind: event.kind,
    amount: Math.abs(event.amount),
    accountId: item?.accountId,
    category: item?.category,
    itemId: event.itemId,
    planned: event.nominal,
  };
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
            accountId: data.accounts[0]?.id,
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
        <DialogTitle className="font-display text-2xl font-medium">{title}</DialogTitle>
        <DialogDescription>
          {draft.mode === "pay"
            ? t.tx.payDescription(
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
          onValueChange={(v: string[]) => v[0] && setKind(v[0] as ItemKind)}
          variant="outline"
          aria-label={t.common.kind}
        >
          <ToggleGroupItem value="expense">{t.common.spending}</ToggleGroupItem>
          <ToggleGroupItem value="income">{t.common.income}</ToggleGroupItem>
        </ToggleGroup>
      )}

      <div className="grid grid-cols-[1fr_auto] gap-3">
        <Field label={t.common.amount} id="tx-amount">
          <Input
            id="tx-amount"
            type={amountsHidden() ? "password" : "text"}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={t.common.amountPlaceholder}
            autoFocus
            aria-invalid={error ? true : undefined}
            data-testid="tx-amount"
          />
        </Field>
        <Field label={t.common.date} id="tx-date">
          <Input
            id="tx-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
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
        <Field label={t.common.account} id="tx-account">
          <Select value={account} onValueChange={(v) => setAccount(String(v ?? ""))}>
            <SelectTrigger id="tx-account" className="w-full">
              <SelectValue placeholder={t.common.choose}>
                {(v: string) => data.accounts.find((a) => a.id === v)?.name ?? t.common.choose}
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
        </Field>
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
        <p className="text-soluk -mt-1 text-sm" data-testid="tx-statement">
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

      <DialogFooter className="gap-2">
        {draft.mode === "edit" && (
          <Button
            type="button"
            variant="ghost"
            className="text-muhur-acik mr-auto"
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

export function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}
