/**
 * Senaryo: "Bunu 12 taksitle alırsam?" Ufkun altında açılan kısa satır. Hiçbir şey kaydedilmez;
 * geçerli bir tutar yazılınca ufukta ikinci (kesik, pirinç) çizgi belirir ve tek cümle farkı
 * söyler. Ödeme yolu Nakit / Kart / Kredi: Kredi seçilirse taksitler (kesim günü yazılmış ilk
 * kartın) ekstrelerine, değilse ayda bir bugünden itibaren düşer.
 */
import { useState } from "react";
import type { Forecast, IsoDate } from "@/core";
import type { ScryeData } from "@/storage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { dateLocative } from "./dashboard";
import { AmountInput } from "./AmountInput";
import { filterAmountInput } from "./amountFilter";
import { getLang, t as dictOf, type Lang } from "@/i18n";
import { useT } from "@/i18n/react";
import { cardCycleOf, dayMonth, moneyShort, parseAmount, type Scenario } from "./model";
import { availableMethods, type PayMethod } from "./payMethod";
import { PayMethodPicker } from "./PayMethodPicker";

const CHOICES = [1, 2, 3, 4, 6, 9, 12, 18, 24];

/** Form metninden senaryo; tutar geçersizse null. */
export function scenarioFrom(
  input: { name: string; amount: string; installments: number; accountId?: string },
  today: IsoDate,
  lang: Lang = getLang(),
): Scenario | null {
  const amount = parseAmount(input.amount, lang);
  if (amount === null || amount <= 0) return null;
  const s: Scenario = {
    name: input.name.trim() || dictOf(lang).scenario.defaultName,
    amount,
    installments: input.installments,
    date: today,
  };
  if (input.accountId) s.accountId = input.accountId;
  return s;
}

export function ScenarioBar({
  data,
  today,
  onChange,
}: {
  data: ScryeData;
  today: IsoDate;
  onChange: (s: Scenario | null) => void;
}) {
  const t = useT();
  const sc = t.scenario;
  // Kredi: kesim/son ödeme günü yazılmış ilk kart (taksitler ekstrelere düşer). Nakit ve Kart
  // ayda bir bugünden itibaren düşer. Hesabı olmayan yol gösterilmez.
  const card = data.accounts.find((a) => cardCycleOf(a))?.id;
  const methods = availableMethods(data.accounts).filter((m) => m !== "credit" || card);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<{
    name: string;
    amount: string;
    installments: number;
    method: PayMethod | undefined;
  }>({
    name: "",
    amount: "",
    installments: 12,
    method: card ? "credit" : methods[0],
  });
  const update = (patch: Partial<typeof form>) => {
    const next = { ...form, ...patch };
    setForm(next);
    onChange(
      scenarioFrom({ ...next, accountId: next.method === "credit" ? card : undefined }, today),
    );
  };
  const close = () => {
    setOpen(false);
    setForm((f) => ({ ...f, name: "", amount: "" }));
    onChange(null);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-pirinc hover:border-pirinc cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-colors"
        data-testid="scenario-open"
      >
        {sc.open}
      </button>
    );
  }
  return (
    <div
      className="bg-yuzey-2 flex flex-wrap items-center gap-2 rounded-lg px-3 py-2.5 text-sm"
      data-testid="scenario"
    >
      <span className="font-semibold">{sc.lead}</span>
      <Input
        aria-label={sc.what}
        value={form.name}
        onChange={(e) => update({ name: e.target.value })}
        placeholder={sc.whatPlaceholder}
        className="bg-card h-8 w-32"
      />
      <AmountInput
        aria-label={sc.total}
        value={form.amount}
        onChange={(e) => update({ amount: filterAmountInput(e.target.value) })}
        placeholder={sc.totalPlaceholder}
        wrapperClassName="w-36"
        className="bg-card h-8"
        autoFocus
        data-testid="scenario-amount"
      />
      <Select
        value={String(form.installments)}
        onValueChange={(v) => update({ installments: Number(v ?? 1) })}
      >
        <SelectTrigger
          aria-label={sc.installments}
          className="bg-card h-8 w-36"
          data-testid="scenario-installments"
        >
          <SelectValue>
            {(v: string) => (v === "1" ? t.common.singlePayment : t.common.installments(Number(v)))}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {CHOICES.map((n) => (
            <SelectItem key={n} value={String(n)}>
              {n === 1 ? t.common.singlePayment : t.common.installments(n)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {methods.length > 1 && (
        <PayMethodPicker
          methods={methods}
          value={form.method}
          onChange={(method) => update({ method })}
          label={sc.how}
          size="sm"
          data-testid="scenario-method"
        />
      )}
      <Button variant="ghost" size="sm" className="ml-auto rounded-full" onClick={close}>
        {t.common.close}
      </Button>
    </div>
  );
}

/** Senaryonun gerçek tahminden farkı, tek cümle. */
export function scenarioSentence(
  base: Forecast,
  alt: Forecast,
  n: number,
  lang: Lang = getLang(),
): string {
  const sc = dictOf(lang).scenario;
  const lowest = (f: Forecast) =>
    f.days.slice(0, n).reduce((m, d) => (d.closing < m.closing ? d : m), f.days[0]!);
  const firstNeg = (f: Forecast) => f.days.slice(0, n).find((d) => d.closing < 0)?.date ?? null;
  const a = lowest(alt);
  const b = lowest(base);
  const negAlt = firstNeg(alt);
  const negBase = firstNeg(base);
  const low = sc.low(
    dayMonth(a.date, lang),
    moneyShort(a.closing, lang),
    moneyShort(b.closing, lang),
  );
  if (negAlt && (!negBase || negAlt < negBase)) {
    return sc.goesNegative(dateLocative(negAlt, lang), low);
  }
  if (negAlt) return sc.stillNegative(low);
  return sc.staysPositive(n, low);
}
