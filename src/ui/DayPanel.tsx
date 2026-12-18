/**
 * Takvim > gün paneli: bir güne tıklayınca hücrenin yanında açılan küçük pencere. Üstte günün
 * neti ve tahmini gün sonu bakiyesi; altında kayıtlı hareketler ve planlı kalemler
 * (ödendi/bekliyor/işaretlenmedi/kartla, ekstreler); altta "Bu güne ekle". Hesap `day.ts`.
 *
 * Satırlar eylemlidir: işleme tıklamak düzenleme penceresini açar; ödenmemiş planlı kalemde
 * "Ödendi/Geldi" günü gelmişse tek tıkla işaretler, günü gelmemişse erken ödeme penceresini
 * açar (ileri tarihli tekrar hiçbir zaman sessizce ödenmez; `plannedAction`). Sağ tık menüsü
 * aynı eylemleri ve tutarı kopyalamayı sunar (AppContextMenu); pencere açan eylem paneli kapatır.
 *
 * Takvim hücreleri `Popover.Trigger` (aynı `handle`, `payload` = gün) olduğu için pencere tıklanan
 * hücreye bağlanır; Esc kapatır, odak hücreye döner.
 */
import { Popover } from "@base-ui/react/popover";
import { Check, Plus, XIcon } from "lucide-react";
import type { Forecast, ForecastEvent, IsoDate } from "@/core";
import type { IconStyle, ScryeData, Transaction } from "@/storage";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/react";
import { dayDetail, plannedAction, type DayMovement, type DayPlanned } from "./day";
import { iconKindOf, ItemIcon, type IconKind } from "./ItemIcon";
import { resolveIcon } from "./iconStyle";
import { dayMonth, dayMonthShort, dayMonthWeekday, money } from "./model";
import { useRowMenu } from "./AppContextMenu";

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
  /** Günü gelmiş planlı kalemi tek tıkla işaretler (Önümüzdeki günler ile aynı akış). */
  onPay?: (events: ForecastEvent[]) => void;
  /** Ödeme penceresi: günü gelmemiş kalemde erken ödeme. */
  onEditPay?: (event: ForecastEvent) => void;
  /** İşlem satırı: düzenleme penceresi. */
  onEditTx?: (tx: Transaction) => void;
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
                "bg-popover text-popover-foreground w-[min(380px,calc(100vw-24px))] overflow-y-auto rounded-xl border p-4 text-sm shadow-xl outline-none",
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
  onPay,
  onEditPay,
  onEditTx,
}: Omit<Props, "handle"> & { date: IsoDate; handle: DayHandle }) {
  const t = useT();
  const g = t.gun;
  const menu = useRowMenu();
  const d = dayDetail(data, forecast, date, today);
  const empty = d.movements.length === 0 && d.planned.length === 0 && d.variable === 0;
  const act = (p: DayPlanned) => {
    const e = p.event;
    if (!e) return;
    const action = plannedAction(p, today);
    if (action === "pay" && onPay) onPay([e]);
    else if (action === "early" && onEditPay) {
      // Erken ödeme pencereden, tarih orada seçilir; gün paneli önce kapanır.
      handle.close();
      onEditPay(e);
    }
  };

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center gap-2">
        <Popover.Title className="m-0 flex flex-1 items-center gap-2 text-base leading-tight font-bold">
          {dayMonthWeekday(date)}
          {d.tense === "today" && (
            <span className="bg-pirinc text-vurgu-yazi rounded-full px-2 py-0.5 text-[11px] font-bold">
              {t.almanac.today}
            </span>
          )}
        </Popover.Title>
        <Popover.Close
          render={
            <Button variant="outline" size="icon-sm" className="bg-card shrink-0 rounded-full" />
          }
          aria-label={t.common.close}
        >
          <XIcon />
        </Popover.Close>
      </div>

      {!empty && (
        <dl className="m-0 grid grid-cols-2 gap-2">
          <div className="bg-yuzey-2 rounded-lg px-3 py-2" title={g.netHint}>
            <dt className="text-soluk text-xs font-semibold">{g.net}</dt>
            <dd
              className={cn(
                "m-0 mt-0.5 text-[15px] font-bold whitespace-nowrap",
                d.net > 0 && "text-yosun",
              )}
              data-testid="day-net"
            >
              {money(d.net, { signed: true })}
            </dd>
          </div>
          {d.closing !== null && (
            <div className="bg-yuzey-2 rounded-lg px-3 py-2">
              <dt className="text-soluk text-xs font-semibold">{g.closing}</dt>
              <dd
                className={cn(
                  "m-0 mt-0.5 text-[15px] font-bold whitespace-nowrap",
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

      {empty && <p className="text-soluk m-0">{g.empty}</p>}

      {d.movements.length > 0 && (
        <Section title={g.movements} testId="day-movements">
          {d.movements.map((m) => (
            <Row
              key={m.tx.id}
              icon={iconKindOf(data, { itemId: m.tx.itemId, kind: m.tx.kind })}
              iconStyle={resolveIcon(m.tx, data)}
              name={m.name}
              note={movementNote(m, g)}
              amount={m.amount}
              muted={m.onCard}
              onOpen={
                onEditTx
                  ? () => {
                      handle.close();
                      onEditTx(m.tx);
                    }
                  : undefined
              }
              openLabel={t.takvim2.editTx(m.name)}
              onMenu={menu({
                type: "tx",
                tx: m.tx,
                amount: m.amount,
                title: m.name,
                close: () => handle.close(),
              })}
            />
          ))}
        </Section>
      )}

      {(d.planned.length > 0 || d.variable !== 0) && (
        <Section title={g.planned} testId="day-planned">
          {d.planned.map((p) => {
            const action = plannedAction(p, today);
            const canAct =
              action !== null && !data.readOnly && (action === "pay" ? !!onPay : !!onEditPay);
            const income = p.amount > 0;
            const itemId = p.statement ? undefined : p.key.split("|")[0];
            return (
              <Row
                key={p.key}
                icon={
                  p.statement
                    ? "statement"
                    : iconKindOf(data, {
                        itemId: p.key.split("|")[0],
                        kind: income ? "income" : "expense",
                      })
                }
                iconStyle={
                  p.statement ? undefined : resolveIcon({ itemId: p.key.split("|")[0] }, data)
                }
                name={p.name}
                note={plannedNote(p, date, g)}
                amount={p.amount}
                muted={!p.counted}
                warn={p.state === "overdue"}
                struck={p.state === "paid"}
                state={p.state}
                onMenu={menu({
                  type: "planned",
                  amount: p.amount,
                  income,
                  event: action !== null ? p.event : undefined,
                  itemId: data.items.some((i) => i.id === itemId) ? itemId : undefined,
                  title: p.name,
                  close: () => handle.close(),
                })}
                action={
                  canAct ? (
                    <button
                      type="button"
                      onClick={() => act(p)}
                      className={cn(
                        "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs font-semibold transition-colors",
                        action === "pay"
                          ? "bg-pirinc text-vurgu-yazi border-transparent hover:opacity-90"
                          : "text-soluk hover:text-foreground hover:border-pirinc",
                      )}
                      aria-label={
                        action === "pay"
                          ? t.takvim2.payAria(p.name, income)
                          : t.takvim2.payEarly(p.name, income)
                      }
                      data-testid="day-pay"
                      data-early={action === "early" ? "true" : undefined}
                    >
                      <Check className="size-3.5" strokeWidth={2.6} />
                      {t.takvim2.pay(income)}
                    </button>
                  ) : undefined
                }
              />
            );
          })}
          {d.variable !== 0 && <Row icon="tx" name={g.variable} amount={d.variable} muted />}
        </Section>
      )}

      {onAdd && (
        <Button
          variant="outline"
          className="bg-card h-9 self-start rounded-full px-4 font-semibold"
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
      <h3 className="text-soluk-2 m-0 mb-1 text-[11.5px] font-bold tracking-[0.06em] uppercase">
        {title}
      </h3>
      <ul className="m-0 -mx-1.5 list-none p-0" data-testid={testId}>
        {children}
      </ul>
    </section>
  );
}

/**
 * Simge · ad ve altında not · tutar · (varsa) eylem. Ad kısalır, tutar hiç kırılmaz. `onOpen`
 * verilirse satırın ad/tutar kısmı düğmedir (işlemi düzenle).
 */
function Row({
  icon,
  iconStyle,
  name,
  note,
  amount,
  muted,
  warn,
  struck,
  state,
  action,
  onOpen,
  openLabel,
  onMenu,
}: {
  icon: IconKind;
  iconStyle?: IconStyle;
  name: string;
  note?: string;
  amount: number;
  muted?: boolean;
  warn?: boolean;
  struck?: boolean;
  state?: string;
  action?: React.ReactNode;
  onOpen?: () => void;
  openLabel?: string;
  /** Sağ tık menüsünün hedefi (useRowMenu). */
  onMenu?: (e: React.MouseEvent) => void;
}) {
  const content = (
    <>
      <ItemIcon kind={icon} style={iconStyle} size="sm" className={cn(muted && "opacity-60")} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span
          className={cn(
            "truncate font-semibold",
            muted && "text-soluk font-medium",
            struck && "line-through",
          )}
          title={name}
        >
          {name}
        </span>
        {note && (
          <span
            className={cn("truncate text-xs", warn ? "text-muhur-acik font-medium" : "text-soluk")}
          >
            {note}
          </span>
        )}
      </span>
      <span
        className={cn(
          "shrink-0 font-bold whitespace-nowrap",
          !muted && (amount > 0 ? "text-yosun" : amount < 0 && "text-muhur-acik"),
          muted && "text-soluk font-semibold",
          struck && "line-through",
        )}
      >
        {money(amount, { signed: true })}
      </span>
    </>
  );
  return (
    <li className="flex items-center gap-2" data-state={state} onContextMenu={onMenu}>
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          className="hover:bg-yuzey-2 flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left transition-colors"
          title={openLabel}
        >
          {content}
        </button>
      ) : (
        <span className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-1.5">{content}</span>
      )}
      {action && <span className="pr-1.5">{action}</span>}
    </li>
  );
}
