/**
 * Kalem ekleme ve düzenleme: tek seferlik ya da tekrarlı gelir/gider.
 * Ay günü ve hafta günü seçici; kuralın sonraki 5 tarihi yazarken canlı önizlenir.
 */
import { useMemo, useState, type FormEvent } from "react";
import {
  validateRule,
  weekday,
  type Frequency,
  type IsoDate,
  type ItemKind,
  type MonthDay,
  type RecurrenceRule,
  type Weekday,
  type WeekendPolicy,
} from "@/core";
import type { ItemGroup, RuleItem, ScryeData } from "@/storage";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import {
  amountInput,
  amountsHidden,
  categoriesOf,
  groupCategory,
  fullDate,
  describeRule,
  money,
  parseAmount,
  previewDates,
  slugify,
  uniqueId,
  WEEKDAYS,
} from "./model";
import { Field } from "./TxDialogs";

export type ItemDraft =
  { mode: "new"; kind: ItemKind; group?: ItemGroup } | { mode: "edit"; item: RuleItem };

const GROUPS: { value: ItemGroup | "none"; label: string }[] = [
  { value: "none", label: "Sabit gider" },
  { value: "bill", label: "Fatura" },
  { value: "subscription", label: "Abonelik" },
  { value: "installment", label: "Taksit / kredi" },
];

interface Props {
  draft: ItemDraft | null;
  data: ScryeData;
  today: IsoDate;
  onClose: () => void;
  onSave: (item: RuleItem, done: string) => Promise<boolean>;
  onDelete: (item: RuleItem) => Promise<boolean>;
}

const FREQS: { value: Frequency; label: string }[] = [
  { value: "once", label: "Tek sefer" },
  { value: "weekly", label: "Haftalık" },
  { value: "monthly", label: "Aylık" },
  { value: "yearly", label: "Yıllık" },
];

const WEEKEND: { value: WeekendPolicy; label: string }[] = [
  { value: "none", label: "Olduğu gibi kalsın" },
  { value: "before", label: "Önceki cumaya alınsın" },
  { value: "after", label: "Sonraki pazartesiye kalsın" },
];

const SHIFTED_FROM: Partial<Record<Weekday, string>> = { 6: "cumartesiden", 7: "pazardan" };

type EndMode = "never" | "date" | "count";

const PLACEHOLDER: Partial<Record<ItemGroup | "none" | "income", string>> = {
  income: "Maaş",
  bill: "Elektrik faturası",
  subscription: "Müzik aboneliği",
  installment: "Telefon taksidi",
};

const NEW_TITLE: Partial<Record<ItemGroup | "none", string>> = {
  bill: "Yeni fatura",
  subscription: "Yeni abonelik",
  installment: "Yeni taksit",
};

export function ItemDialog(props: Props) {
  const { draft, onClose } = props;
  return (
    <Dialog open={draft !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        {draft && (
          <ItemForm key={draft.mode === "edit" ? draft.item.id : "new"} {...props} draft={draft} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ItemForm({ draft, data, today, onClose, onSave, onDelete }: Props & { draft: ItemDraft }) {
  const item = draft.mode === "edit" ? draft.item : null;
  const r = item?.rule;
  const [name, setName] = useState(item?.name ?? "");
  const [kind, setKind] = useState<ItemKind>(
    item?.kind ?? (draft.mode === "new" ? draft.kind : "expense"),
  );
  const [amount, setAmount] = useState(item ? amountInput(item.amount) : "");
  const categories = categoriesOf(data);
  const [category, setCategory] = useState(
    item?.category ??
      (draft.mode === "new" && draft.group ? groupCategory(draft.group, categories) : ""),
  );
  const [account, setAccount] = useState(item?.accountId ?? data.accounts[0]?.id ?? "");
  const [freq, setFreq] = useState<Frequency>(r?.freq ?? "monthly");
  const [start, setStart] = useState<IsoDate>(r?.start ?? today);
  const [interval, setInterval] = useState(String(r?.interval ?? 1));
  const [monthDays, setMonthDays] = useState<MonthDay[]>(r?.monthDays ?? [Number(today.slice(8))]);
  const [weekdays, setWeekdays] = useState<Weekday[]>(r?.weekdays ?? [weekday(today)]);
  const newGroup = draft.mode === "new" ? draft.group : undefined;
  const [group, setGroup] = useState<ItemGroup | "none">(item?.group ?? newGroup ?? "none");
  /** Tür değişince kategori boşsa ya da önceki türün önerisiyse yeni türün önerisine geçer. */
  const changeGroup = (next: ItemGroup | "none") => {
    if (!category || category === groupCategory(group, categories)) {
      setCategory(groupCategory(next, categories));
    }
    setGroup(next);
  };
  const [endMode, setEndMode] = useState<EndMode>(
    r?.count || newGroup === "installment" ? "count" : r?.end ? "date" : "never",
  );
  const [end, setEnd] = useState<IsoDate>(r?.end ?? "");
  const [count, setCount] = useState(String(r?.count ?? 6));
  const [weekend, setWeekend] = useState<WeekendPolicy>(r?.weekend ?? "none");
  const [note, setNote] = useState(item?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const rule: RecurrenceRule = useMemo(() => {
    const every = Math.max(1, Math.trunc(Number(interval)) || 1);
    const next: RecurrenceRule = {
      // Düzenlemede istisnalar ve ay-günü politikası korunur.
      ...(r ? { exceptions: r.exceptions, missingDay: r.missingDay } : {}),
      freq,
      start,
    };
    if (weekend !== "none") next.weekend = weekend;
    if (freq !== "once") {
      if (every > 1 && freq !== "yearly") next.interval = every;
      if (endMode === "date" && end) next.end = end;
      if (endMode === "count") next.count = Math.max(1, Math.trunc(Number(count)) || 1);
    }
    if (freq === "monthly") next.monthDays = [...monthDays].sort(sortDays);
    if (freq === "weekly") next.weekdays = [...weekdays].sort((a, b) => a - b);
    if (!next.exceptions?.length) delete next.exceptions;
    if (!next.missingDay) delete next.missingDay;
    if (!next.weekend) delete next.weekend;
    return next;
  }, [r, freq, start, interval, monthDays, weekdays, endMode, end, count, weekend]);

  const ruleErrors = validateRule(rule);
  const preview = ruleErrors.length ? [] : previewDates(rule, today, 5);
  const value = parseAmount(amount);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Kaleme bir ad ver.");
    if (value === null) return setError("Tutarı 250 ya da 1.250,50 gibi yaz.");
    if (ruleErrors.length) return setError(ruleErrors[0]!);
    setError(null);
    setBusy(true);
    const id = item?.id ?? uniqueId(slugify(name), new Set(data.items.map((i) => i.id)));
    const saved: RuleItem = {
      id,
      name: name.trim(),
      kind,
      amount: value,
      rule,
      category: category || undefined,
      accountId: account || undefined,
      note,
    };
    if (kind === "expense" && group !== "none") saved.group = group;
    const ok = await onSave(saved, item ? `${saved.name} kaydedildi.` : `${saved.name} eklendi.`);
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <form onSubmit={submit} className="grid gap-5" data-testid="item-form">
      <DialogHeader>
        <DialogTitle className="font-display text-2xl font-medium">
          {item ? item.name : kind === "income" ? "Yeni gelir" : (NEW_TITLE[group] ?? "Yeni gider")}
        </DialogTitle>
        <DialogDescription>
          Kira, maaş, abonelik, taksit gibi düzenli ya da tarihi belli kalemler. Her kalem veri
          klasöründe ayrı bir not dosyasıdır.
        </DialogDescription>
      </DialogHeader>

      <div className="grid grid-cols-[1fr_auto] items-end gap-3">
        <Field label="Ad" id="item-name">
          <Input
            id="item-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={PLACEHOLDER[kind === "income" ? "income" : group] ?? "Kira"}
            autoFocus
            data-testid="item-name"
          />
        </Field>
        <ToggleGroup
          value={[kind]}
          onValueChange={(v: string[]) => v[0] && setKind(v[0] as ItemKind)}
          variant="outline"
          aria-label="Tür"
        >
          <ToggleGroupItem value="expense">Gider</ToggleGroupItem>
          <ToggleGroupItem value="income">Gelir</ToggleGroupItem>
        </ToggleGroup>
      </div>

      {kind === "expense" && (
        <ToggleGroup
          value={[group]}
          onValueChange={(v: string[]) => v[0] && changeGroup(v[0] as ItemGroup | "none")}
          variant="outline"
          aria-label="Gider türü"
          data-testid="item-group"
        >
          {GROUPS.map((g) => (
            <ToggleGroupItem key={g.value} value={g.value}>
              {g.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}

      <div className="grid grid-cols-3 gap-3">
        <Field
          label={kind === "expense" && group === "installment" ? "Aylık taksit (₺)" : "Tutar (₺)"}
          id="item-amount"
        >
          <Input
            id="item-amount"
            type={amountsHidden() ? "password" : "text"}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0,00"
            data-testid="item-amount"
          />
        </Field>
        <Field label="Kategori" id="item-category">
          <Select value={category} onValueChange={(v) => setCategory(String(v ?? ""))}>
            <SelectTrigger id="item-category" className="w-full">
              <SelectValue placeholder="Seç" />
            </SelectTrigger>
            <SelectContent>
              {(category && !categories.includes(category)
                ? [...categories, category]
                : categories
              ).map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Hesap" id="item-account">
          <Select value={account} onValueChange={(v) => setAccount(String(v ?? ""))}>
            <SelectTrigger id="item-account" className="w-full">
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

      <section className="border-t pt-4" aria-label="Tekrar">
        <ToggleGroup
          value={[freq]}
          onValueChange={(v: string[]) => v[0] && setFreq(v[0] as Frequency)}
          variant="outline"
          aria-label="Tekrar türü"
          data-testid="item-freq"
        >
          {FREQS.map((f) => (
            <ToggleGroupItem key={f.value} value={f.value}>
              {f.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <div className="mt-4 grid gap-4">
          {freq === "monthly" && (
            <div>
              <p className="text-soluk mb-2 text-sm">
                Ayın hangi günleri? Birden çok seçebilirsin.
              </p>
              <div
                className="grid w-fit grid-cols-8 gap-1"
                role="group"
                aria-label="Ay günleri"
                data-testid="month-days"
              >
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                  <DayChip
                    key={d}
                    on={monthDays.includes(d)}
                    onClick={() => setMonthDays(toggle(monthDays, d))}
                  >
                    {d}
                  </DayChip>
                ))}
                <DayChip
                  wide
                  on={monthDays.includes("last")}
                  onClick={() => setMonthDays(toggle(monthDays, "last"))}
                >
                  Son gün
                </DayChip>
              </div>
              {monthDays.some((d) => d !== "last" && d > 28) && (
                <p className="text-soluk mt-2 text-sm">
                  O gün olmayan aylarda ayın son gününe kayar.
                </p>
              )}
            </div>
          )}

          {freq === "weekly" && (
            <div>
              <p className="text-soluk mb-2 text-sm">Haftanın hangi günleri?</p>
              <div
                className="flex flex-wrap gap-1"
                role="group"
                aria-label="Hafta günleri"
                data-testid="week-days"
              >
                {([1, 2, 3, 4, 5, 6, 7] as const).map((w) => (
                  <DayChip
                    key={w}
                    wide
                    on={weekdays.includes(w)}
                    onClick={() => setWeekdays(toggle(weekdays, w))}
                  >
                    {WEEKDAYS[w].short}
                  </DayChip>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-[auto_auto_1fr] items-end gap-3">
            <Field label={freq === "once" ? "Tarih" : "Başlangıç"} id="item-start">
              <Input
                id="item-start"
                type="date"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </Field>
            {(freq === "weekly" || freq === "monthly") && (
              <Field
                label={freq === "weekly" ? "Kaç haftada bir" : "Kaç ayda bir"}
                id="item-interval"
              >
                <Input
                  id="item-interval"
                  type="number"
                  min={1}
                  max={52}
                  className="w-24"
                  value={interval}
                  onChange={(e) => setInterval(e.target.value)}
                />
              </Field>
            )}
            {freq !== "once" && (
              <Field label="Bitiş" id="item-end">
                <div className="flex gap-2">
                  <Select value={endMode} onValueChange={(v) => setEndMode(v as EndMode)}>
                    <SelectTrigger id="item-end" className="w-40">
                      <SelectValue>
                        {(v: EndMode) =>
                          ({ never: "Bitmez", date: "Şu tarihte", count: "Şu kadar kez" })[v]
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="never">Bitmez</SelectItem>
                      <SelectItem value="date">Şu tarihte</SelectItem>
                      <SelectItem value="count">Şu kadar kez</SelectItem>
                    </SelectContent>
                  </Select>
                  {endMode === "date" && (
                    <Input
                      type="date"
                      aria-label="Bitiş tarihi"
                      value={end}
                      onChange={(e) => setEnd(e.target.value)}
                      className="w-40"
                    />
                  )}
                  {endMode === "count" && (
                    <Input
                      type="number"
                      min={1}
                      aria-label="Kaç kez"
                      value={count}
                      onChange={(e) => setCount(e.target.value)}
                      className="w-24"
                    />
                  )}
                </div>
              </Field>
            )}
          </div>

          <Field label="Hafta sonuna denk gelirse" id="item-weekend">
            <Select value={weekend} onValueChange={(v) => setWeekend(v as WeekendPolicy)}>
              <SelectTrigger id="item-weekend" className="w-64">
                <SelectValue>
                  {(v: WeekendPolicy) => WEEKEND.find((w) => w.value === v)?.label}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {WEEKEND.map((w) => (
                  <SelectItem key={w.value} value={w.value}>
                    {w.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
      </section>

      <section
        className="bg-sayfa rounded-md px-4 py-3"
        aria-live="polite"
        data-testid="item-preview"
      >
        {ruleErrors.length ? (
          <p className="text-muhur-acik text-sm">{ruleErrors[0]}</p>
        ) : (
          <>
            <p className="font-display text-pirinc text-base italic">{describeRule(rule)}</p>
            {preview.length === 0 ? (
              <p className="text-soluk text-sm">Bugünden sonra tekrar yok.</p>
            ) : (
              <ol className="mt-1 grid gap-0.5 text-sm">
                {preview.map((o) => (
                  <li key={o.nominal} className="flex gap-2">
                    <span>{fullDate(o.date)}</span>
                    {o.date !== o.nominal && (
                      <span className="text-soluk">
                        ({SHIFTED_FROM[weekday(o.nominal)] ?? "tarihinden"} kaydı)
                      </span>
                    )}
                    <span className="leader" aria-hidden="true" />
                    {value !== null && (
                      <span>{money(kind === "income" ? value : -value, { signed: true })}</span>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </section>

      <Field label="Not" id="item-note">
        <Textarea
          id="item-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          placeholder="İsteğe bağlı; dosyada serbest metin olarak durur."
        />
      </Field>

      {error && (
        <p className="text-muhur-acik text-sm" role="alert">
          {error}
        </p>
      )}

      <DialogFooter className="gap-2">
        {item && (
          <Button
            type="button"
            variant="ghost"
            className="text-muhur-acik mr-auto"
            onClick={async () => {
              if (!confirmDelete) return setConfirmDelete(true);
              if (await onDelete(item)) onClose();
            }}
          >
            {confirmDelete ? "Silmek için tekrar tıkla" : "Sil"}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onClose}>
          Vazgeç
        </Button>
        <Button type="submit" disabled={busy} data-testid="item-submit">
          {item ? "Kaydet" : "Ekle"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function DayChip({
  on,
  wide,
  onClick,
  children,
}: {
  on: boolean;
  wide?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "h-8 rounded-sm border text-sm tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        wide ? "col-span-2 px-3" : "w-9",
        on
          ? "bg-pirinc text-background border-pirinc font-medium"
          : "hover:bg-accent text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function sortDays(a: MonthDay, b: MonthDay): number {
  return (a === "last" ? 32 : a) - (b === "last" ? 32 : b);
}
