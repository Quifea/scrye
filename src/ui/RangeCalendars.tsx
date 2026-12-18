/**
 * Dönem takvimleri: Takvim sayfasında ay takviminin altında, kullanıcının eklediği aralıklar
 * (ör. "15-15" maaş dönemi). Her biri kendi ‹ › gezgini, dönem özeti (gelir, gider, net, dönem
 * sonu, en düşük bakiye) ve ay takvimiyle aynı gün hücreleriyle çizilir. Liste `scrye.yaml`
 * `takvimler:` alanında durur; ekleme, düzenleme, sıralama ve silme buradan.
 */
import { useMemo, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Pencil, Plus } from "lucide-react";
import { addDays, weekday, type Forecast, type IsoDate } from "@/core";
import type { RangeCalendar, RangeSpec, ScryeConfig, ScryeData } from "@/storage";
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
import { dayMonth, dayMonthYear, money, weekdayName } from "./model";
import { DatePicker } from "./DatePicker";
import { Segmented } from "./ledgerUi";
import { Field } from "./TxDialogs";
import {
  periodAt,
  periodLength,
  shiftPeriod,
  summarizePeriod,
  type PastFlow,
  type Period,
} from "./periods";
import type { Run } from "./useScrye";

interface Props {
  data: ScryeData;
  today: IsoDate;
  forecast: Forecast;
  store: { saveConfig: (c: ScryeConfig) => Promise<void> };
  run: Run;
  /** Ay takviminin gün hücresi (Almanac); `inPeriod` false ise soluk boş gün. */
  renderCell: (date: IsoDate, inPeriod: boolean, tabbable: boolean, prefix: string) => ReactNode;
  onGridKey: (e: KeyboardEvent<HTMLDivElement>) => void;
}

type Editing = { index: number | null } | null;

export function RangeCalendars({
  data,
  today,
  forecast,
  store,
  run,
  renderCell,
  onGridKey,
}: Props) {
  const t = useT();
  const tr = t.ranges;
  const calendars = useMemo(() => data.config.rangeCalendars ?? [], [data.config.rangeCalendars]);
  const [editing, setEditing] = useState<Editing>(null);
  const past = useMemo<PastFlow[]>(
    () =>
      data.transactions
        .filter((x) => x.date < today)
        .map((x) => ({ date: x.date, kind: x.kind, amount: x.amount })),
    [data.transactions, today],
  );

  const save = (next: RangeCalendar[], done: string) =>
    run(() => store.saveConfig({ ...data.config, rangeCalendars: next }), done);

  const move = (i: number, dir: -1 | 1) => {
    const next = [...calendars];
    [next[i], next[i + dir]] = [next[i + dir]!, next[i]!];
    void save(next, tr.saved);
  };

  return (
    <section className="mt-4 grid gap-4" aria-label={tr.sectionLabel} data-testid="range-calendars">
      {calendars.map((cal, i) => (
        <RangeCard
          // Sıra değişince durum (gösterilen dönem) takvimle birlikte gitsin.
          key={`${i}-${JSON.stringify(cal.spec)}-${cal.name}`}
          cal={cal}
          index={i}
          count={calendars.length}
          today={today}
          forecast={forecast}
          past={past}
          renderCell={renderCell}
          onGridKey={onGridKey}
          readOnly={data.readOnly}
          onEdit={() => setEditing({ index: i })}
          onMove={(dir) => move(i, dir)}
        />
      ))}
      {!data.readOnly && (
        <button
          type="button"
          onClick={() => setEditing({ index: null })}
          className="border-cizgi text-soluk hover:text-foreground hover:bg-yuzey-2 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-3 text-[13.5px] font-semibold transition-colors"
          data-testid="range-add"
        >
          <Plus className="size-4" />
          {tr.add}
          {calendars.length === 0 && (
            <span className="text-soluk-2 font-normal max-sm:hidden">· {tr.addHint}</span>
          )}
        </button>
      )}
      <RangeDialog
        open={editing !== null}
        initial={editing?.index != null ? calendars[editing.index] : undefined}
        today={today}
        onClose={() => setEditing(null)}
        onSave={async (cal) => {
          const index = editing?.index ?? null;
          const next =
            index === null ? [...calendars, cal] : calendars.map((c, i) => (i === index ? cal : c));
          if (await save(next, index === null ? tr.added : tr.saved)) setEditing(null);
        }}
        onDelete={
          editing?.index != null
            ? async () => {
                const index = editing.index!;
                if (
                  await save(
                    calendars.filter((_, i) => i !== index),
                    tr.removed,
                  )
                )
                  setEditing(null);
              }
            : undefined
        }
      />
    </section>
  );
}

/** Takvimin görünen adı: kullanıcının verdiği ya da türünden. */
export function rangeName(cal: RangeCalendar, t: ReturnType<typeof useT>): string {
  if (cal.name) return cal.name;
  const a = t.ranges.autoName;
  return cal.spec.kind === "monthly" ? a.monthly(cal.spec.day) : a[cal.spec.kind];
}

/** "15 Aralık – 15 Ocak 2027": yıl yalnız bu yıldan farklıysa ya da yıl dönüyorsa yazılır. */
export function periodText(p: Period, today: IsoDate): string {
  const sameYear = p.start.slice(0, 4) === p.end.slice(0, 4);
  const thisYear = p.end.slice(0, 4) === today.slice(0, 4);
  const start = sameYear ? dayMonth(p.start) : dayMonthYear(p.start);
  const end = sameYear && thisYear ? dayMonth(p.end) : dayMonthYear(p.end);
  return `${start} – ${end}`;
}

/** Izgara: dönemin ilk gününün haftasının pazartesinden son gününün haftasının pazarına. */
function periodCells(p: Period): { date: IsoDate; inPeriod: boolean }[] {
  const from = addDays(p.start, 1 - weekday(p.start));
  const to = addDays(p.end, 7 - weekday(p.end));
  const out: { date: IsoDate; inPeriod: boolean }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    out.push({ date: d, inPeriod: d >= p.start && d <= p.end });
  }
  return out;
}

function RangeCard({
  cal,
  index,
  count,
  today,
  forecast,
  past,
  renderCell,
  onGridKey,
  readOnly,
  onEdit,
  onMove,
}: {
  cal: RangeCalendar;
  index: number;
  count: number;
  today: IsoDate;
  forecast: Forecast;
  past: readonly PastFlow[];
  renderCell: Props["renderCell"];
  onGridKey: Props["onGridKey"];
  readOnly: boolean;
  onEdit: () => void;
  onMove: (dir: -1 | 1) => void;
}) {
  const t = useT();
  const tr = t.ranges;
  const [steps, setSteps] = useState(0);
  const home = useMemo(() => periodAt(cal.spec, today), [cal.spec, today]);
  const period = useMemo(() => shiftPeriod(cal.spec, home, steps), [cal.spec, home, steps]);
  const summary = useMemo(
    () => summarizePeriod(period, forecast.days, past, today),
    [period, forecast.days, past, today],
  );
  const cells = periodCells(period);
  const name = rangeName(cal, t);
  const range = periodText(period, today);
  const prefix = `donem${index}`;
  const tabDate = today >= period.start && today <= period.end ? today : period.start;
  const isPast = period.end < today;

  const stat = (label: string, value: ReactNode, note?: ReactNode, tone?: string) => (
    <div className="min-w-0">
      <div className="text-soluk-2 text-[11.5px] font-bold tracking-[0.06em] uppercase">
        {label}
      </div>
      <div className={cn("text-[15px] font-semibold whitespace-nowrap", tone)}>{value}</div>
      {note && <div className="text-soluk-2 truncate text-[11.5px]">{note}</div>}
    </div>
  );

  return (
    <section
      className="bg-card min-w-0 rounded-xl border p-4 shadow-(--golge)"
      aria-label={tr.calendarLabel(name, range)}
      data-testid="range-calendar"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="truncate text-[17px] font-bold tracking-[-0.01em]">{name}</h2>
          <p className="text-soluk text-[13px]" data-testid="range-period">
            {range} · {tr.days(periodLength(period))}
            {isPast && <> · {tr.past}</>}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {cal.spec.kind !== "custom" && (
            <div className="bg-card mr-1 flex h-8 items-center rounded-full border p-0.5">
              <button
                type="button"
                className="hover:bg-yuzey-2 grid size-7 cursor-pointer place-items-center rounded-full"
                onClick={() => setSteps((s) => s - 1)}
                aria-label={tr.prev}
                data-testid="range-prev"
              >
                <ChevronLeft className="size-4" />
              </button>
              <button
                type="button"
                disabled={steps === 0}
                onClick={() => setSteps(0)}
                className="text-pirinc disabled:text-soluk-2 enabled:hover:bg-yuzey-2 h-7 cursor-pointer rounded-full px-2.5 text-[12.5px] font-semibold disabled:cursor-default"
              >
                {tr.thisPeriod}
              </button>
              <button
                type="button"
                className="hover:bg-yuzey-2 grid size-7 cursor-pointer place-items-center rounded-full"
                onClick={() => setSteps((s) => s + 1)}
                aria-label={tr.next}
                data-testid="range-next"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
          )}
          {count > 1 && !readOnly && (
            <>
              <Button
                variant="ghost"
                size="icon-xs"
                disabled={index === 0}
                onClick={() => onMove(-1)}
                aria-label={tr.moveUp(name)}
              >
                <ArrowUp />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                disabled={index === count - 1}
                onClick={() => onMove(1)}
                aria-label={tr.moveDown(name)}
              >
                <ArrowDown />
              </Button>
            </>
          )}
          {!readOnly && (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={onEdit}
              aria-label={tr.edit(name)}
              data-testid="range-edit"
            >
              <Pencil />
            </Button>
          )}
        </div>
      </div>

      <div
        className="bg-yuzey-2/50 mb-3 grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-3 rounded-lg px-3 py-2.5"
        data-testid="range-summary"
      >
        {stat(tr.income, money(summary.income), undefined, "text-yosun")}
        {stat(tr.expense, money(-summary.expense, { signed: true }))}
        {stat(
          tr.net,
          money(summary.net, { signed: true }),
          undefined,
          summary.net < 0 ? "text-muhur-acik" : undefined,
        )}
        {stat(
          tr.closing,
          summary.closing === null ? "—" : money(summary.closing),
          summary.closing === null ? (isPast ? tr.past : tr.beyond) : undefined,
          summary.closing !== null && summary.closing < 0 ? "text-muhur-acik" : undefined,
        )}
        {stat(
          tr.lowest,
          summary.lowest ? money(summary.lowest.closing) : "—",
          summary.firstNegative
            ? tr.negativeOn(dayMonth(summary.firstNegative))
            : summary.lowest
              ? tr.lowestOn(dayMonth(summary.lowest.date))
              : undefined,
          summary.lowest && summary.lowest.closing < 0 ? "text-muhur-acik" : undefined,
        )}
      </div>

      <div
        className="grid grid-cols-[repeat(7,minmax(0,1fr))] gap-1.5"
        role="grid"
        aria-label={tr.calendarLabel(name, range)}
        onKeyDown={onGridKey}
      >
        {([1, 2, 3, 4, 5, 6, 7] as const).map((w) => (
          <div
            key={w}
            role="columnheader"
            className="text-soluk-2 px-2 pb-1 text-[11.5px] font-bold tracking-[0.06em] uppercase"
          >
            {weekdayName(w, "short")}
          </div>
        ))}
        {cells.map(({ date, inPeriod }) => renderCell(date, inPeriod, date === tabDate, prefix))}
      </div>
    </section>
  );
}

function RangeDialog({
  open,
  initial,
  today,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean;
  initial: RangeCalendar | undefined;
  today: IsoDate;
  onClose: () => void;
  onSave: (cal: RangeCalendar) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const t = useT();
  const tr = t.ranges;
  const [shownFor, setShownFor] = useState<{ open: boolean; initial?: RangeCalendar }>({
    open: false,
  });
  const [name, setName] = useState("");
  const [kind, setKind] = useState<RangeSpec["kind"]>("monthly");
  const [dayText, setDayText] = useState("15");
  const [anchor, setAnchor] = useState<IsoDate>(today);
  const [start, setStart] = useState<IsoDate>(today);
  const [end, setEnd] = useState<IsoDate>(addDays(today, 13));
  const [busy, setBusy] = useState(false);
  // Pencere her açılışta düzenlenen takvimle (ya da boş) başlar.
  if (open !== shownFor.open || initial !== shownFor.initial) {
    setShownFor({ open, initial });
    if (open) {
      const s = initial?.spec;
      setName(initial?.name ?? "");
      setKind(s?.kind ?? "monthly");
      setDayText(s?.kind === "monthly" ? String(s.day) : "15");
      setAnchor(s?.kind === "biweekly" ? s.anchor : today);
      setStart(s?.kind === "custom" ? s.start : today);
      setEnd(s?.kind === "custom" ? s.end : addDays(today, 13));
    }
  }
  const day = /^\d{1,2}$/.test(dayText.trim()) ? Number(dayText.trim()) : NaN;
  const dayOk = Number.isInteger(day) && day >= 1 && day <= 31;
  const spec: RangeSpec | null =
    kind === "monthly"
      ? dayOk
        ? { kind, day }
        : null
      : kind === "biweekly"
        ? { kind, anchor }
        : start <= end
          ? { kind, start, end }
          : { kind, start: end, end: start };
  const preview = spec && spec.kind !== "custom" ? periodText(periodAt(spec, today), today) : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!spec) return;
    setBusy(true);
    try {
      await onSave({ name: name.trim(), spec });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="grid gap-4" data-testid="range-dialog">
          <DialogHeader>
            <DialogTitle>{initial ? tr.editTitle : tr.newTitle}</DialogTitle>
            <DialogDescription>{tr.dialogDesc}</DialogDescription>
          </DialogHeader>
          <Field label={tr.name} id="range-name">
            <Input
              id="range-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={tr.namePlaceholder}
              maxLength={60}
              data-testid="range-name"
            />
          </Field>
          <Segmented
            label={tr.kindLabel}
            value={kind}
            onChange={setKind}
            full
            options={(["monthly", "biweekly", "custom"] as const).map((k) => ({
              value: k,
              label: tr.kind[k],
            }))}
            data-testid="range-kind"
          />
          <p
            id="range-kind-desc"
            className="text-soluk -mt-2 text-[12.5px]"
            data-testid="range-kind-desc"
          >
            {tr.kindDesc[kind]}
          </p>
          {kind === "monthly" && (
            <Field label={tr.day} id="range-day">
              <Input
                id="range-day"
                inputMode="numeric"
                value={dayText}
                onChange={(e) => setDayText(e.target.value)}
                className="w-24"
                aria-invalid={!dayOk}
                aria-describedby="range-day-hint"
                data-testid="range-day"
              />
              <p
                id="range-day-hint"
                className={cn("text-[12.5px]", dayOk ? "text-soluk" : "text-muhur-acik")}
              >
                {dayOk ? tr.dayHint(day) : tr.dayInvalid}
              </p>
              {preview && (
                <p className="text-[12.5px] font-medium" data-testid="range-preview">
                  {tr.preview(preview)}
                </p>
              )}
            </Field>
          )}
          {kind === "biweekly" && (
            <Field label={tr.anchor} id="range-anchor">
              <DatePicker
                id="range-anchor"
                label={tr.anchor}
                value={anchor}
                onChange={setAnchor}
                today={today}
              />
              <p className="text-soluk text-[12.5px]">{tr.anchorHint}</p>
              {preview && (
                <p className="text-[12.5px] font-medium" data-testid="range-preview">
                  {tr.preview(preview)}
                </p>
              )}
            </Field>
          )}
          {kind === "custom" && (
            <div className="grid grid-cols-2 gap-3">
              <Field label={tr.start} id="range-start">
                <DatePicker
                  id="range-start"
                  label={tr.start}
                  value={start}
                  onChange={setStart}
                  today={today}
                />
              </Field>
              <Field label={tr.end} id="range-end">
                <DatePicker
                  id="range-end"
                  label={tr.end}
                  value={end}
                  onChange={setEnd}
                  today={today}
                />
              </Field>
            </div>
          )}
          <DialogFooter className="sm:justify-between">
            {onDelete ? (
              <Button
                type="button"
                variant="destructive"
                onClick={() => void onDelete()}
                data-testid="range-delete"
              >
                {t.common.delete}
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                {t.common.cancel}
              </Button>
              <Button type="submit" disabled={busy || !spec} data-testid="range-save">
                {t.common.save}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
