/**
 * Kalem ekleme ve düzenleme: tek seferlik ya da tekrarlı gelir/gider.
 * Ay günü ve hafta günü seçici; kuralın sonraki 5 tarihi yazarken canlı önizlenir. Ödeme yolu
 * yalnız Nakit / Kart / Kredi (`PayMethodField`); hesap adı seçilmez.
 */
import { useMemo, useState, type FormEvent } from "react";
import {
  isValidIsoDate,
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
import type { IconStyle, ItemGroup, RuleItem, ScryeData } from "@/storage";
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
  weekdayName,
} from "./model";
import { DATE_FIELD, Field, KIND_ON } from "./TxDialogs";
import { DatePicker } from "./DatePicker";
import { IconPicker } from "./IconPicker";
import { autoAppearance } from "./ItemIcon";
import { categoryStyle } from "./iconStyle";
import { groupOf } from "./ledger";
import { initialAccount } from "./payMethod";
import { PayMethodField } from "./PayMethodPicker";
import type { Dict } from "@/i18n";
import { useT } from "@/i18n/react";
import { AmountInput } from "./AmountInput";
import { currencySymbol } from "./currency";
import { filterAmountInput } from "./amountFilter";

export type ItemDraft =
  { mode: "new"; kind: ItemKind; group?: ItemGroup } | { mode: "edit"; item: RuleItem };

const GROUPS: (ItemGroup | "none")[] = ["none", "bill", "subscription", "installment"];

interface Props {
  draft: ItemDraft | null;
  data: ScryeData;
  today: IsoDate;
  onClose: () => void;
  onSave: (item: RuleItem, done: string) => Promise<boolean>;
  onDelete: (item: RuleItem) => Promise<boolean>;
}

const FREQS: Frequency[] = ["once", "weekly", "monthly", "yearly"];

const WEEKEND: WeekendPolicy[] = ["none", "before", "after"];

type EndMode = "never" | "date" | "count";

/**
 * Formun kural hatası, arayüz dilinde. Formdan çıkabilecek hatalar eşlenir; motorun ayrıntılı
 * (Türkçe) iletisi yalnız beklenmeyen durumda görünür.
 */
function ruleError(rule: RecurrenceRule, errors: string[], t: Dict): string {
  const e = t.rule.errors;
  if (!isValidIsoDate(rule.start)) return e.badStart;
  if (rule.end !== undefined && !isValidIsoDate(rule.end)) return e.badEnd;
  if (rule.end !== undefined && rule.end < rule.start) return e.endBeforeStart;
  if (rule.monthDays?.length === 0) return e.noMonthDays;
  if (rule.weekdays?.length === 0) return e.noWeekdays;
  return errors[0]!;
}

/** Pencere açılırken kalemin türü. */
function kind0(draft: ItemDraft): ItemKind {
  return draft.mode === "edit" ? draft.item.kind : draft.kind;
}

export function ItemDialog(props: Props) {
  const { draft, onClose } = props;
  return (
    <Dialog open={draft !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-x-hidden overflow-y-auto sm:max-w-2xl">
        {draft && (
          <ItemForm key={draft.mode === "edit" ? draft.item.id : "new"} {...props} draft={draft} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ItemForm({ draft, data, today, onClose, onSave, onDelete }: Props & { draft: ItemDraft }) {
  const t = useT();
  const it = t.item;
  const item = draft.mode === "edit" ? draft.item : null;
  const r = item?.rule;
  const [name, setName] = useState(item?.name ?? "");
  const [kind, setKind] = useState<ItemKind>(kind0(draft));
  const [amount, setAmount] = useState(item ? amountInput(item.amount) : "");
  const categories = categoriesOf(data);
  const [category, setCategory] = useState(
    item?.category ??
      (draft.mode === "new" && draft.group ? groupCategory(draft.group, categories) : ""),
  );
  const [account, setAccount] = useState(
    item ? (item.accountId ?? "") : (initialAccount(data, kind0(draft), true) ?? ""),
  );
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
  /** Kalemin kendi simgesi ve rengi; boşsa kategorininki, o da yoksa otomatik. */
  const [iconStyle, setIconStyle] = useState<IconStyle>(() => {
    const s: IconStyle = {};
    if (item?.icon) s.icon = item.icon;
    if (item?.color) s.color = item.color;
    return s;
  });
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
    if (!name.trim()) return setError(it.needName);
    if (value === null) return setError(t.common.amountHint);
    if (ruleErrors.length) return setError(ruleError(rule, ruleErrors, t));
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
    if (iconStyle.icon) saved.icon = iconStyle.icon;
    if (iconStyle.color) saved.color = iconStyle.color;
    const ok = await onSave(saved, item ? t.common.saved(saved.name) : t.common.added(saved.name));
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <form onSubmit={submit} className="grid gap-5" data-testid="item-form">
      <DialogHeader>
        <DialogTitle>
          {item ? item.name : it.newTitles[kind === "income" ? "income" : group]}
        </DialogTitle>
        <DialogDescription>{it.description}</DialogDescription>
      </DialogHeader>

      <div className="grid grid-cols-[auto_1fr_auto] items-end gap-3">
        <IconPicker
          value={iconStyle}
          onChange={setIconStyle}
          inherited={categoryStyle(data, category)}
          {...autoOf(kind, group, rule)}
          label={name.trim() || it.name}
          hint={t.simge.autoItem}
          className="size-10 rounded-lg"
          data-testid="item-icon"
        />
        <Field label={it.name} id="item-name">
          <Input
            id="item-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={it.placeholders[kind === "income" ? "income" : group]}
            autoFocus
            data-testid="item-name"
          />
        </Field>
        <ToggleGroup
          value={[kind]}
          onValueChange={(v: string[]) => v[0] && setKind(v[0] as ItemKind)}
          variant="outline"
          aria-label={t.common.kind}
        >
          <ToggleGroupItem value="expense" className={KIND_ON.expense}>
            {t.common.expense}
          </ToggleGroupItem>
          <ToggleGroupItem value="income" className={KIND_ON.income}>
            {t.common.income}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {kind === "expense" && (
        <ToggleGroup
          value={[group]}
          onValueChange={(v: string[]) => v[0] && changeGroup(v[0] as ItemGroup | "none")}
          variant="outline"
          aria-label={it.expenseKind}
          data-testid="item-group"
        >
          {GROUPS.map((g) => (
            <ToggleGroupItem key={g} value={g}>
              {it.groups[g]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}

      <div className="grid grid-cols-3 gap-3">
        <Field
          label={
            kind === "expense" && group === "installment"
              ? it.monthlyInstallment(currencySymbol())
              : t.common.amount(currencySymbol())
          }
          id="item-amount"
        >
          <AmountInput
            id="item-amount"
            type={amountsHidden() ? "password" : "text"}
            value={amount}
            onChange={(e) => setAmount(filterAmountInput(e.target.value))}
            placeholder={t.common.amountPlaceholder}
            data-testid="item-amount"
          />
        </Field>
        <Field label={t.common.category} id="item-category">
          <Select value={category} onValueChange={(v) => setCategory(String(v ?? ""))}>
            <SelectTrigger id="item-category" className="w-full">
              <SelectValue placeholder={t.common.choose} />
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
        <PayMethodField
          accounts={data.accounts}
          accountId={account || undefined}
          onChange={(id) => setAccount(id ?? "")}
          income={kind === "income"}
          id="item-method"
          data-testid="item-method"
        />
      </div>

      <section className="bg-foreground/3 rounded-xl border p-4" aria-label={it.repeat}>
        <ToggleGroup
          value={[freq]}
          onValueChange={(v: string[]) => v[0] && setFreq(v[0] as Frequency)}
          variant="outline"
          aria-label={it.repeatKind}
          data-testid="item-freq"
        >
          {FREQS.map((f) => (
            <ToggleGroupItem key={f} value={f}>
              {it.freqs[f]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <div className="mt-4 grid gap-4">
          {freq === "monthly" && (
            <div>
              <p className="text-soluk mb-2 text-sm">{it.monthDaysPrompt}</p>
              <div
                className="grid w-fit grid-cols-8 gap-1"
                role="group"
                aria-label={it.monthDays}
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
                  {it.lastDay}
                </DayChip>
              </div>
              {monthDays.some((d) => d !== "last" && d > 28) && (
                <p className="text-soluk mt-2 text-sm">{it.clampNote}</p>
              )}
            </div>
          )}

          {freq === "weekly" && (
            <div>
              <p className="text-soluk mb-2 text-sm">{it.weekDaysPrompt}</p>
              <div
                className="flex flex-wrap gap-1"
                role="group"
                aria-label={it.weekDays}
                data-testid="week-days"
              >
                {([1, 2, 3, 4, 5, 6, 7] as const).map((w) => (
                  <DayChip
                    key={w}
                    wide
                    on={weekdays.includes(w)}
                    onClick={() => setWeekdays(toggle(weekdays, w))}
                  >
                    {weekdayName(w, "short")}
                  </DayChip>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-end gap-3">
            {/* Başlangıç geçmişte de ileride de olabilir; bitiş başlangıçtan önce olamaz. */}
            <Field label={freq === "once" ? t.common.date : it.start} id="item-start">
              <DatePicker
                id="item-start"
                label={freq === "once" ? t.common.date : it.start}
                value={start}
                onChange={setStart}
                today={today}
                className={cn(DATE_FIELD, "min-w-44")}
              />
            </Field>
            {(freq === "weekly" || freq === "monthly") && (
              <Field label={freq === "weekly" ? it.everyWeeks : it.everyMonths} id="item-interval">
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
              <Field label={it.end} id="item-end">
                <div className="flex gap-2">
                  <Select value={endMode} onValueChange={(v) => setEndMode(v as EndMode)}>
                    <SelectTrigger id="item-end" className="w-40">
                      <SelectValue>{(v: EndMode) => it.endModes[v]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="never">{it.endModes.never}</SelectItem>
                      <SelectItem value="date">{it.endModes.date}</SelectItem>
                      <SelectItem value="count">{it.endModes.count}</SelectItem>
                    </SelectContent>
                  </Select>
                  {endMode === "date" && (
                    <DatePicker
                      label={it.endDate}
                      value={end}
                      onChange={setEnd}
                      min={isValidIsoDate(start) ? start : undefined}
                      today={today}
                      className={cn(DATE_FIELD, "w-44")}
                    />
                  )}
                  {endMode === "count" && (
                    <Input
                      type="number"
                      min={1}
                      aria-label={it.count}
                      value={count}
                      onChange={(e) => setCount(e.target.value)}
                      className="w-24"
                    />
                  )}
                </div>
              </Field>
            )}
          </div>

          <Field label={it.weekendLabel} id="item-weekend">
            <Select value={weekend} onValueChange={(v) => setWeekend(v as WeekendPolicy)}>
              <SelectTrigger id="item-weekend" className="w-64">
                <SelectValue>{(v: WeekendPolicy) => it.weekend[v]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {WEEKEND.map((w) => (
                  <SelectItem key={w} value={w}>
                    {it.weekend[w]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
      </section>

      <section
        className="border-pirinc/30 bg-pirinc/6 rounded-xl border px-4 py-3.5"
        aria-live="polite"
        data-testid="item-preview"
      >
        {ruleErrors.length ? (
          <p className="text-muhur-acik text-sm">{ruleError(rule, ruleErrors, t)}</p>
        ) : (
          <>
            <p className="text-pirinc text-[15px] font-bold">{describeRule(rule)}</p>
            {preview.length === 0 ? (
              <p className="text-soluk text-sm">{it.noMore}</p>
            ) : (
              <ol className="m-0 mt-2 grid list-none gap-1 p-0 text-sm">
                {preview.map((o) => (
                  <li key={o.nominal} className="flex items-baseline gap-2">
                    <span>{fullDate(o.date)}</span>
                    {o.date !== o.nominal && (
                      <span className="text-soluk text-xs">
                        {it.shiftedFrom(weekday(o.nominal) >= 6 ? weekday(o.nominal) : null)}
                      </span>
                    )}
                    {value !== null && (
                      <span
                        className={cn(
                          "ml-auto font-semibold tabular-nums",
                          kind === "income" && "text-yosun",
                        )}
                      >
                        {money(kind === "income" ? value : -value, { signed: true })}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </section>

      <Field label={t.common.note} id="item-note">
        <Textarea
          id="item-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          placeholder={it.notePlaceholder}
        />
      </Field>

      {error && (
        <p className="text-muhur-acik text-sm" role="alert">
          {error}
        </p>
      )}

      <DialogFooter>
        {item && (
          <Button
            type="button"
            variant="ghost"
            className="text-muhur-acik hover:bg-muhur/10 hover:text-muhur-acik sm:mr-auto"
            onClick={async () => {
              if (!confirmDelete) return setConfirmDelete(true);
              if (await onDelete(item)) onClose();
            }}
          >
            {confirmDelete ? it.confirmDelete : t.common.delete}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onClose}>
          {t.common.cancel}
        </Button>
        <Button type="submit" disabled={busy} data-testid="item-submit">
          {item ? t.common.save : t.common.add}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Formdaki kalemin otomatik simgesi: kayıtlı kalemle aynı kural (`groupOf`). */
function autoOf(kind: ItemKind, group: ItemGroup | "none", rule: RecurrenceRule) {
  const draft = { kind, rule, group: group === "none" ? undefined : group } as RuleItem;
  const { icon, color } = autoAppearance(groupOf(draft));
  return { autoIcon: icon, autoColor: color };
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
        "h-9 cursor-pointer rounded-full border text-sm font-medium tabular-nums transition-colors focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none",
        wide ? "col-span-2 px-3.5" : "w-9",
        on
          ? "bg-pirinc text-vurgu-yazi border-pirinc font-bold"
          : "bg-card text-foreground hover:border-soluk-2",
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
