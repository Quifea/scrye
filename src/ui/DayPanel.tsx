/**
 * Takvim > gün paneli: bir güne tıklayınca hücrenin yanında açılan küçük pencere. Günün kayıtlı
 * hareketleri, planlı kalemleri (ödendi/bekliyor/işaretlenmedi/kartla, ekstreler), net ve tahmini
 * gün sonu bakiyesi; altta "Bu güne ekle". Hesap `day.ts` `dayDetail`.
 *
 * Takvim hücreleri `Popover.Trigger` (aynı `handle`, `payload` = gün) olduğu için pencere tıklanan
 * hücreye bağlanır; Esc kapatır, odak hücreye döner.
 */
import { Popover } from "@base-ui/react/popover";
import { Plus, XIcon } from "lucide-react";
import type { Forecast, IsoDate } from "@/core";
import type { ScryeData } from "@/storage";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/react";
import { dayDetail, type DayMovement, type DayPlanned } from "./day";
import { dayMonth, dayMonthShort, dayMonthWeekday, money } from "./model";

export type DayHandle = Popover.Handle<IsoDate>;

export function createDayHandle(): DayHandle {
  return Popover.createHandle<IsoDate>();
}

interface Props {
  handle: DayHandle;
  data: ScryeData;
  forecast: Forecast;
  today: IsoDate;
  /** Verilmezse "Bu güne ekle" görünmez. */
  onAdd?: (date: IsoDate) => void;
}

export function DayPanel({ handle, ...rest }: Props) {
  return (
    <Popover.Root handle={handle}>
      {({ payload }) => (
        <Popover.Portal>
          <Popover.Positioner
            side="bottom"
            align="center"
            sideOffset={6}
            collisionPadding={12}
            className="z-50"
          >
            <Popover.Popup
              className={cn(
                "bg-popover text-popover-foreground ring-foreground/10 w-[min(360px,calc(100vw-24px))] overflow-y-auto rounded-xl p-4 text-sm shadow-lg ring-1 outline-none",
                "max-h-[min(560px,var(--available-height))] origin-(--transform-origin)",
                "data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 duration-100",
              )}
              data-testid="day-panel"
            >
              {payload && <DayBody date={payload} handle={handle} {...rest} />}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      )}
    </Popover.Root>
  );
}

function DayBody({
  date,
  handle,
  data,
  forecast,
  today,
  onAdd,
}: Omit<Props, "handle"> & { date: IsoDate; handle: DayHandle }) {
  const t = useT();
  const g = t.gun;
  const d = dayDetail(data, forecast, date, today);
  const empty = d.movements.length === 0 && d.planned.length === 0 && d.variable === 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-2">
        <Popover.Title className="font-display m-0 flex-1 text-[19px] leading-tight font-medium">
          {dayMonthWeekday(date)}
          {d.tense === "today" && (
            <span className="text-pirinc ml-2 font-sans text-[13px] font-normal">
              {t.almanac.today}
            </span>
          )}
        </Popover.Title>
        <Popover.Close
          render={<Button variant="ghost" size="icon-sm" className="-mt-1 -mr-1 shrink-0" />}
          aria-label={t.common.close}
        >
          <XIcon />
        </Popover.Close>
      </div>

      {empty && <p className="text-soluk m-0">{g.empty}</p>}

      {d.movements.length > 0 && (
        <Section title={g.movements} testId="day-movements">
          {d.movements.map((m) => (
            <Row
              key={m.tx.id}
              name={m.name}
              note={movementNote(m, g)}
              amount={m.amount}
              muted={m.onCard}
            />
          ))}
        </Section>
      )}

      {(d.planned.length > 0 || d.variable !== 0) && (
        <Section title={g.planned} testId="day-planned">
          {d.planned.map((p) => (
            <Row
              key={p.key}
              name={p.name}
              note={plannedNote(p, date, g)}
              amount={p.amount}
              muted={!p.counted}
              warn={p.state === "overdue"}
              struck={p.state === "paid"}
              state={p.state}
            />
          ))}
          {d.variable !== 0 && <Row name={g.variable} amount={d.variable} muted />}
        </Section>
      )}

      {!empty && (
        <dl className="m-0 border-t pt-2.5">
          <div className="flex items-baseline gap-2" title={g.netHint}>
            <dt className="text-soluk">{g.net}</dt>
            <span className="leader" aria-hidden="true" />
            <dd
              className={cn("m-0 shrink-0 whitespace-nowrap", d.net > 0 && "text-yosun")}
              data-testid="day-net"
            >
              {money(d.net, { signed: true })}
            </dd>
          </div>
          {d.closing !== null && (
            <div className="mt-1 flex items-baseline gap-2">
              <dt className="text-soluk">{g.closing}</dt>
              <span className="leader" aria-hidden="true" />
              <dd
                className={cn(
                  "m-0 shrink-0 font-medium whitespace-nowrap",
                  d.closing < 0 && "text-muhur-acik",
                )}
                data-testid="day-closing"
              >
                {money(d.closing)}
              </dd>
            </div>
          )}
        </dl>
      )}

      {onAdd && (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          disabled={data.readOnly}
          onClick={() => {
            handle.close();
            onAdd(date);
          }}
          data-testid="day-add"
        >
          <Plus /> {g.add}
        </Button>
      )}
    </div>
  );
}

type Gun = ReturnType<typeof useT>["gun"];

function movementNote(m: DayMovement, g: Gun): string {
  const parts: string[] = [];
  if (m.tx.category && m.tx.category !== m.name) parts.push(m.tx.category);
  if (m.onCard) parts.push(g.onCard);
  if (m.tx.installments && m.tx.installments > 1) parts.push(g.installments(m.tx.installments));
  return parts.join(" · ");
}

function plannedNote(p: DayPlanned, date: IsoDate, g: Gun): string {
  switch (p.state) {
    case "paid":
      return g.paid(p.amount > 0, dayMonth(p.paidOn ?? p.nominal));
    case "card":
      return g.card(p.cardName ?? "");
    case "overdue":
      return p.nominal !== date ? g.overdueFrom(dayMonth(p.nominal)) : g.overdue;
    case "pending":
      return p.statement
        ? g.statement(dayMonthShort(p.statement.closing), p.statement.lines)
        : g.pending;
  }
}

function Section({
  title,
  testId,
  children,
}: {
  title: string;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      <h3 className="text-pirinc font-display m-0 mb-1 text-[15px] font-medium italic">{title}</h3>
      <ul className="m-0 list-none p-0" data-testid={testId}>
        {children}
      </ul>
    </section>
  );
}

/** Ad (kısalır) · not · noktalı çizgi · tutar (hiç kırılmaz, hep sağda). */
function Row({
  name,
  note,
  amount,
  muted,
  warn,
  struck,
  state,
}: {
  name: string;
  note?: string;
  amount: number;
  muted?: boolean;
  warn?: boolean;
  struck?: boolean;
  state?: string;
}) {
  return (
    <li
      className={cn(
        "flex items-baseline gap-2 py-0.5",
        amount > 0 && !muted && "text-yosun",
        muted && "text-soluk",
      )}
      data-state={state}
    >
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
        <span className={cn("max-w-full truncate", struck && "line-through")} title={name}>
          {name}
        </span>
        {note && (
          <span
            className={cn("text-[13px] whitespace-nowrap", warn ? "text-muhur-acik" : "text-soluk")}
          >
            {note}
          </span>
        )}
      </span>
      <span className={cn("shrink-0 whitespace-nowrap", struck && "line-through")}>
        {money(amount, { signed: true })}
      </span>
    </li>
  );
}
