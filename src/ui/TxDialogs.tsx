/**
 * İşlem pencereleri: serbest harcama/gelir ekleme ve düzenleme, planlı kalemi "ödendi" işaretleme.
 */
import { useState, type FormEvent, type ReactNode } from "react";
import type { ForecastEvent, IsoDate, ItemKind } from "@/core";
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
import { amountInput, categoriesOf, dayMonth, money, newTransactionId, parseAmount } from "./model";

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
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const linked = base.itemId ? data.items.find((i) => i.id === base.itemId) : undefined;
  const title =
    draft.mode === "pay"
      ? `${draft.event.name}: ${draft.event.kind === "income" ? "geldi" : "ödendi"}`
      : draft.mode === "edit"
        ? "İşlemi düzenle"
        : kind === "income"
          ? "Gelir ekle"
          : "Harcama ekle";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = parseAmount(amount);
    if (value === null) return setError("Tutarı 250 ya da 1.250,50 gibi yaz.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError("Tarih seç.");
    setBusy(true);
    const tx: Transaction = {
      ...base,
      kind,
      amount: value,
      date,
      category: category || undefined,
      accountId: account || undefined,
      note: note.trim() || undefined,
    };
    const done =
      draft.mode === "pay"
        ? `${draft.event.name} ${kind === "income" ? "geldi" : "ödendi"} olarak işaretlendi.`
        : draft.mode === "edit"
          ? "İşlem kaydedildi."
          : `${kind === "income" ? "Gelir" : "Harcama"} eklendi: ${money(value)}.`;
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
            ? `Planlanan: ${money(Math.abs(draft.event.amount))}, ${dayMonth(draft.event.nominal)}. Farklıysa düzelt.`
            : linked
              ? `${linked.name} kalemine bağlı ödeme (${dayMonth(base.planned ?? base.date)}).`
              : "Planlı olmayan harcamalar aylık değişken bütçeden düşer."}
        </DialogDescription>
      </DialogHeader>

      {draft.mode === "new" && (
        <ToggleGroup
          value={[kind]}
          onValueChange={(v: string[]) => v[0] && setKind(v[0] as ItemKind)}
          variant="outline"
          aria-label="Tür"
        >
          <ToggleGroupItem value="expense">Harcama</ToggleGroupItem>
          <ToggleGroupItem value="income">Gelir</ToggleGroupItem>
        </ToggleGroup>
      )}

      <div className="grid grid-cols-[1fr_auto] gap-3">
        <Field label="Tutar (₺)" id="tx-amount">
          <Input
            id="tx-amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0,00"
            autoFocus
            aria-invalid={error ? true : undefined}
            data-testid="tx-amount"
          />
        </Field>
        <Field label="Tarih" id="tx-date">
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
        <Field label="Kategori" id="tx-category">
          <Select value={category} onValueChange={(v) => setCategory(String(v ?? ""))}>
            <SelectTrigger id="tx-category" className="w-full">
              <SelectValue placeholder="Seç" />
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
        <Field label="Hesap" id="tx-account">
          <Select value={account} onValueChange={(v) => setAccount(String(v ?? ""))}>
            <SelectTrigger id="tx-account" className="w-full">
              <SelectValue placeholder="Seç">
                {(v: string) => data.accounts.find((a) => a.id === v)?.name ?? "Seç"}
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

      <Field label="Not" id="tx-note">
        <Input
          id="tx-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="İsteğe bağlı"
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
            Sil
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onClose}>
          Vazgeç
        </Button>
        <Button type="submit" disabled={busy} data-testid="tx-submit">
          {draft.mode === "pay" ? "İşaretle" : draft.mode === "edit" ? "Kaydet" : "Ekle"}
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
