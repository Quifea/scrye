/**
 * Bakiye eşitleme: kullanıcı bankanın gösterdiği gerçek bakiyeyi yazar, fark bugüne tek bir
 * düzeltme işlemi olarak eklenir (banka yüksekse gelir, düşükse gider). Hesap ve kategori
 * boştur; not "Bakiye eşitleme". Hesap `reconcile.ts`'de, bu dosya yalnız pencere.
 */
import { useState, type FormEvent } from "react";
import type { IsoDate, Kurus } from "@/core";
import type { ScryeData, Transaction } from "@/storage";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { amountsHidden, money, newTransactionId, parseAmount } from "./model";
import { reconcileDiff, reconcileDraft } from "./reconcile";
import { filterAmountInput } from "./amountFilter";
import { Field } from "./TxDialogs";
import type { Run } from "./useScrye";

/** Eksi ve sıfır da yazılabilen bakiye: "-1.250,50", "−300", "0". Geçersizse null. */
export function parseBalance(text: string): Kurus | null {
  const t = text.trim().replace(/\s/g, "");
  if (!t) return null;
  const negative = /^[-−]/.test(t);
  const body = negative ? t.slice(1) : t;
  if (/^0+([.,]0+)?$/.test(body)) return 0;
  const k = parseAmount(body);
  return k === null ? null : negative ? -k : k;
}

export function ReconcileDialog({
  open,
  onClose,
  data,
  today,
  balance,
  store,
  run,
}: {
  open: boolean;
  onClose: () => void;
  data: ScryeData;
  today: IsoDate;
  balance: Kurus;
  store: { saveTransaction: (t: Transaction) => Promise<void> };
  run: Run;
}) {
  const t = useT();
  const r = t.reconcile;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const actual = parseBalance(text);
  const diff = actual === null ? null : reconcileDiff(balance, actual);

  const close = () => {
    setText("");
    onClose();
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (actual === null) return;
    const draft = reconcileDraft(balance, actual, today, r.note);
    if (!draft) return close();
    setBusy(true);
    try {
      const tx: Transaction = {
        id: newTransactionId(today, new Set(data.transactions.map((x) => x.id))),
        ...draft,
      };
      if (await run(() => store.saveTransaction(tx), r.done)) close();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={submit} className="grid gap-4" data-testid="reconcile-dialog">
          <DialogHeader>
            <DialogTitle>{r.title}</DialogTitle>
            <DialogDescription>{r.desc}</DialogDescription>
          </DialogHeader>
          <div className="bg-yuzey-2/60 flex items-baseline justify-between rounded-lg px-3 py-2 text-sm">
            <span className="text-soluk">{r.appBalance}</span>
            <span className={cn("font-semibold", balance < 0 && "text-muhur-acik")}>
              {money(balance)}
            </span>
          </div>
          <Field label={r.actual} id="reconcile-actual">
            <Input
              id="reconcile-actual"
              type={amountsHidden() ? "password" : "text"}
              inputMode="decimal"
              value={text}
              onChange={(e) => setText(filterAmountInput(e.target.value, { negative: true }))}
              placeholder={r.placeholder}
              autoFocus
              aria-invalid={text.trim() !== "" && actual === null}
              aria-describedby="reconcile-result"
              data-testid="reconcile-actual"
            />
          </Field>
          <p
            id="reconcile-result"
            className={cn(
              "min-h-5 text-[13px]",
              text.trim() !== "" && actual === null ? "text-muhur-acik" : "text-soluk",
            )}
            data-testid="reconcile-result"
            aria-live="polite"
          >
            {text.trim() === ""
              ? r.hint
              : diff === null
                ? r.invalid
                : diff === 0
                  ? r.same
                  : diff > 0
                    ? r.addIncome(money(diff))
                    : r.addExpense(money(-diff))}
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={busy || actual === null} data-testid="reconcile-save">
              {diff === 0 ? t.common.close : r.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
