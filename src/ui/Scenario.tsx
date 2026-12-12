/**
 * Senaryo: "Bunu 12 taksitle alırsam?" Ufkun altında açılan kısa satır. Hiçbir şey kaydedilmez;
 * geçerli bir tutar yazılınca ufukta ikinci (kesik, pirinç) çizgi belirir ve tek cümle farkı
 * söyler. Kart seçilirse taksitler ekstrelere, değilse ayda bir bugünden itibaren düşer.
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
import { cardCycleOf, dayMonth, moneyShort, parseAmount, type Scenario } from "./model";

const CHOICES = [1, 2, 3, 4, 6, 9, 12, 18, 24];
const NO_CARD = "-";

/** Form metninden senaryo; tutar geçersizse null. */
export function scenarioFrom(
  input: { name: string; amount: string; installments: number; accountId: string },
  today: IsoDate,
): Scenario | null {
  const amount = parseAmount(input.amount);
  if (amount === null || amount <= 0) return null;
  const s: Scenario = {
    name: input.name.trim() || "Senaryo",
    amount,
    installments: input.installments,
    date: today,
  };
  if (input.accountId !== NO_CARD) s.accountId = input.accountId;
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
  const cards = data.accounts.filter((a) => cardCycleOf(a));
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    amount: "",
    installments: 12,
    accountId: cards[0]?.id ?? NO_CARD,
  });
  const update = (patch: Partial<typeof form>) => {
    const next = { ...form, ...patch };
    setForm(next);
    onChange(scenarioFrom(next, today));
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
        className="text-pirinc cursor-pointer text-sm hover:underline"
        data-testid="scenario-open"
      >
        Bunu alırsam?
      </button>
    );
  }
  return (
    <div
      className="bg-sayfa mt-2 flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm"
      data-testid="scenario"
    >
      <span className="font-display text-base italic">Bunu alırsam:</span>
      <Input
        aria-label="Ne alacaksın"
        value={form.name}
        onChange={(e) => update({ name: e.target.value })}
        placeholder="Telefon"
        className="h-8 w-32"
      />
      <Input
        aria-label="Toplam tutar"
        inputMode="decimal"
        value={form.amount}
        onChange={(e) => update({ amount: e.target.value })}
        placeholder="24.000"
        className="h-8 w-28"
        autoFocus
        data-testid="scenario-amount"
      />
      <Select
        value={String(form.installments)}
        onValueChange={(v) => update({ installments: Number(v ?? 1) })}
      >
        <SelectTrigger aria-label="Taksit" className="h-8 w-32" data-testid="scenario-installments">
          <SelectValue>{(v: string) => (v === "1" ? "Tek çekim" : `${v} taksit`)}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {CHOICES.map((n) => (
            <SelectItem key={n} value={String(n)}>
              {n === 1 ? "Tek çekim" : `${n} taksit`}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={form.accountId}
        onValueChange={(v) => update({ accountId: String(v ?? NO_CARD) })}
      >
        <SelectTrigger aria-label="Nasıl ödenecek" className="h-8 w-40">
          <SelectValue>
            {(v: string) =>
              v === NO_CARD ? "Karttan değil" : (cards.find((c) => c.id === v)?.name ?? v)
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {cards.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.name}
            </SelectItem>
          ))}
          <SelectItem value={NO_CARD}>Karttan değil (ayda bir)</SelectItem>
        </SelectContent>
      </Select>
      <Button variant="ghost" size="sm" className="ml-auto" onClick={close}>
        Kapat
      </Button>
    </div>
  );
}

/** Senaryonun gerçek tahminden farkı, tek cümle. */
export function scenarioSentence(base: Forecast, alt: Forecast, n: number): string {
  const lowest = (f: Forecast) =>
    f.days.slice(0, n).reduce((m, d) => (d.closing < m.closing ? d : m), f.days[0]!);
  const firstNeg = (f: Forecast) => f.days.slice(0, n).find((d) => d.closing < 0)?.date ?? null;
  const a = lowest(alt);
  const b = lowest(base);
  const negAlt = firstNeg(alt);
  const negBase = firstNeg(base);
  const low = `en düşük nokta ${dayMonth(a.date)}: ${moneyShort(a.closing)} (şimdi ${moneyShort(b.closing)})`;
  if (negAlt && (!negBase || negAlt < negBase)) {
    return `Alırsan ${dateLocative(negAlt)} eksiye düşüyorsun; ${low}.`;
  }
  if (negAlt) return `Alırsan ${low}.`;
  return `Alırsan ${n} günde eksiye düşmüyorsun; ${low}.`;
}
