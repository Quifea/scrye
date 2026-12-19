/**
 * Sağ kart: işaretlenmemiş geçmiş kalemler ve önümüzdeki günler; her satırda kalem simgesi, ad,
 * tarih etiketi, tutar ve yuvarlak kutucuk. Günü gelmiş kalemde kutucuk tek tıkla
 * "ödendi/geldi" işaretler; satırın üstü çizilir, söner ve kapanır, kayıt bu kısa hareketten
 * sonra yazılır. Günü gelmemiş kalemde kutucuk erken ödeme
 * penceresini açar. Ada tıklamak tutarı düzeltme penceresini açar.
 */
import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import { nominalDates, type Forecast, type ForecastEvent, type IsoDate } from "@/core";
import type { ScryeData } from "@/storage";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { t as dictOf } from "@/i18n";
import { useT } from "@/i18n/react";
import { iconKindOf, ItemIcon } from "./ItemIcon";
import { resolveIcon } from "./iconStyle";
import { dayMonth, dayMonthShort, dayMonthWeekday, money, quickPayable } from "./model";

const LIMIT = 9;
/** Satırın sönme süresi; kayıt bundan sonra yazılır. Hareket azaltma açıksa beklenmez. */
const LEAVE_MS = 550;

function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

export function Upcoming({
  data,
  forecast,
  onPay,
  onEditPay,
}: {
  data: ScryeData;
  forecast: Forecast;
  onPay: (events: ForecastEvent[]) => void;
  onEditPay: (event: ForecastEvent) => void;
}) {
  const t = useT();
  const u = t.upcoming;
  const overdue = forecast.overdue;
  const upcoming: ForecastEvent[] = [];
  for (const day of forecast.days) {
    for (const e of day.events) if (!e.overdue) upcoming.push(e);
    if (upcoming.length >= LIMIT) break;
  }
  const groups = new Map<IsoDate, ForecastEvent[]>();
  for (const e of upcoming.slice(0, LIMIT)) groups.set(e.date, [...(groups.get(e.date) ?? []), e]);
  const neg = forecast.firstNegativeDay;
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  const tick = (e: ForecastEvent) => {
    // Günü gelmemiş tekrar tek tıkla ödenmez: erken ödeme penceresi açılır, tarih orada seçilir.
    if (!quickPayable(e, forecast.today)) return onEditPay(e);
    const key = e.itemId + e.nominal;
    if (leaving.has(key)) return;
    if (reducedMotion()) return onPay([e]);
    setLeaving((s) => new Set(s).add(key));
    timers.current.push(
      window.setTimeout(() => {
        onPay([e]);
        setLeaving((s) => {
          const next = new Set(s);
          next.delete(key);
          return next;
        });
      }, LEAVE_MS),
    );
  };

  const count = upcoming.slice(0, LIMIT).length;

  return (
    <aside className="bg-card min-w-0 rounded-xl border p-5 shadow-(--golge)" aria-label={u.title}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-base font-bold tracking-[-0.01em]">{u.title}</h2>
        {count > 0 && (
          <span className="bg-yuzey-2 text-soluk rounded-full px-2.5 py-0.5 text-xs font-semibold">
            {t.takvim2.upcomingCount(count)}
          </span>
        )}
      </div>

      {overdue.length > 0 && (
        <div
          className="bg-muhur/10 border-muhur/30 mb-3 rounded-lg border px-3.5 py-3 text-[13.5px] leading-snug"
          data-testid="overdue"
        >
          <p>{overdueSentence(overdue)}</p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <Button
              size="sm"
              className="rounded-full px-3 font-semibold"
              onClick={() => onPay(overdue)}
              data-testid="pay-overdue"
            >
              {overdue.length > 1 ? u.markAll : u.mark}
            </Button>
            {overdue.length > 1 &&
              overdue.slice(0, 3).map((e) => (
                <Button
                  key={e.itemId + e.nominal}
                  variant="outline"
                  size="sm"
                  className="bg-card rounded-full px-3"
                  onClick={() => onEditPay(e)}
                >
                  {dayMonth(e.nominal)}
                </Button>
              ))}
          </div>
        </div>
      )}

      {groups.size === 0 && <p className="text-soluk text-sm">{u.empty}</p>}

      <ul className="m-0 -mx-2 list-none p-0" data-testid="upcoming">
        {[...groups].flatMap(([date, events]) =>
          events.map((e) => {
            const warn = neg !== null && date === neg;
            if (e.card) {
              return (
                <StatementRow
                  key={e.itemId + e.date}
                  event={e}
                  data={data}
                  today={forecast.today}
                  warn={warn}
                />
              );
            }
            const tag = <DateTag date={date} today={forecast.today} warn={warn} />;
            if (e.itemId.startsWith("islem:")) {
              // İleri tarihli, zaten kayıtlı işlem: işaretlenecek bir şey yok.
              const id = e.itemId.slice("islem:".length);
              const ref = data.transactions.find((tx) => tx.id === id) ?? e;
              return (
                <li key={e.itemId} className={ROW} title={u.futureTx}>
                  <ItemIcon kind={iconKindOf(data, ref)} style={resolveIcon(ref, data)} />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-semibold">{e.name}</span>
                    <SubLine tag={tag} text={u.recorded} />
                  </span>
                  <Amount value={e.amount} warn={warn} />
                  <span className="size-5" aria-hidden="true" />
                </li>
              );
            }
            const gone = leaving.has(e.itemId + e.nominal);
            const due = quickPayable(e, forecast.today);
            const item = data.items.find((i) => i.id === e.itemId);
            const sub = item?.category || weekdayOf(date);
            return (
              <li
                key={e.itemId + e.nominal}
                className={cn(ROW, "row-pay", gone ? "row-leaving" : "max-h-16 py-2")}
              >
                <ItemIcon kind={iconKindOf(data, e)} style={resolveIcon(e, data)} />
                <span className="flex min-w-0 flex-col">
                  <span className="flex min-w-0">
                    <button
                      type="button"
                      className={cn(
                        "min-w-0 cursor-pointer truncate rounded-sm text-left font-semibold hover:underline focus-visible:underline",
                        gone && "line-through",
                      )}
                      onClick={() => onEditPay(e)}
                      title={`${e.name}${installmentNote(e, data)} · ${u.editHint}`}
                    >
                      {e.name}
                      {installmentNote(e, data)}
                    </button>
                  </span>
                  <SubLine tag={tag} text={sub} />
                </span>
                <Amount value={e.amount} warn={warn} />
                <span className="relative grid size-5 place-items-center">
                  <input
                    type="checkbox"
                    className={cn(
                      "peer border-soluk-2 hover:border-pirinc checked:border-pirinc checked:bg-pirinc size-5 cursor-pointer appearance-none rounded-full border-2 transition-colors",
                      !due && "border-dashed",
                    )}
                    aria-label={
                      due
                        ? u.markAs(e.name, dayMonth(e.date), e.amount > 0)
                        : t.earlyPay.markEarly(e.name, dayMonth(e.date), e.amount > 0)
                    }
                    title={
                      due
                        ? u.markAs(e.name, dayMonth(e.date), e.amount > 0)
                        : t.earlyPay.markEarly(e.name, dayMonth(e.date), e.amount > 0)
                    }
                    onChange={() => tick(e)}
                    checked={gone}
                    data-testid="pay-checkbox"
                    data-early={due ? undefined : "true"}
                  />
                  <Check
                    className="text-vurgu-yazi pointer-events-none absolute size-3 opacity-0 peer-checked:opacity-100"
                    strokeWidth={3}
                    aria-hidden="true"
                  />
                </span>
              </li>
            );
          }),
        )}
      </ul>
    </aside>
  );
}

/** Satır ızgarası: simge · ad ve alt satır · tutar · kutucuk. */
const ROW =
  "hover:bg-yuzey-2 grid grid-cols-[36px_minmax(0,1fr)_auto_20px] items-center gap-x-3 rounded-lg px-2 py-2 transition-colors";

/** Adın yanındaki küçük tarih etiketi ("18 Ara"); planlı, yaklaşan rengi. */
function DateTag({ date, today, warn }: { date: IsoDate; today: IsoDate; warn: boolean }) {
  const t = useT();
  return (
    <span
      className={cn(
        "shrink-0 font-bold whitespace-nowrap",
        warn ? "text-muhur-acik" : date === today ? "text-pirinc" : "text-uyari",
      )}
      title={dayMonthWeekday(date)}
    >
      {date === today ? t.almanac.today : dayMonthShort(date)}
    </span>
  );
}

/** Alt satır: tarih etiketi · kategori ya da not. */
function SubLine({ tag, text }: { tag: React.ReactNode; text: string }) {
  return (
    <span className="flex min-w-0 items-baseline gap-1.5 text-xs">
      {tag}
      {text && (
        <>
          <span className="text-soluk-2" aria-hidden="true">
            ·
          </span>
          <span className="text-soluk truncate">{text}</span>
        </>
      )}
    </span>
  );
}

function weekdayOf(date: IsoDate): string {
  const w = dayMonthWeekday(date).split(", ");
  return w[w.length - 1] ?? "";
}

/**
 * Kart ekstresi: işaretlenmez (son ödeme gününde ödendiği varsayılır); tıklayınca içindeki
 * harcama ve taksitler açılır.
 */
function StatementRow({
  event,
  data,
  today,
  warn,
}: {
  event: ForecastEvent;
  data: ScryeData;
  today: IsoDate;
  warn: boolean;
}) {
  const t = useT();
  const card = event.card!;
  // Aynı kalemin tekrarları (haftalık spor gibi) tek satırda: "Spor salonu ×7".
  const rows: { key: string; text: string; amount: number }[] = [];
  const planned = new Map<string, { name: string; amount: number; count: number }>();
  for (const l of card.lines) {
    if (l.planned) {
      const g = planned.get(l.sourceId) ?? { name: l.name, amount: 0, count: 0 };
      g.amount += l.amount;
      g.count += 1;
      planned.set(l.sourceId, g);
    } else {
      rows.push({
        key: l.sourceId + (l.index ?? "") + l.sourceDate,
        text: `${l.name}${l.count && l.count > 1 ? `, ${l.index}/${l.count}` : ""}, ${dayMonth(l.sourceDate)}`,
        amount: l.amount,
      });
    }
  }
  for (const [id, g] of planned) {
    rows.push({ key: id, text: g.count > 1 ? `${g.name} ×${g.count}` : g.name, amount: g.amount });
  }
  return (
    <li className="rounded-lg" data-testid="statement-row">
      <details className="group">
        <summary
          className={cn(ROW, "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}
          title={t.takvim2.showLines}
        >
          <ItemIcon kind={iconKindOf(data, event)} style={resolveIcon(event, data)} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-semibold group-hover:underline">{event.name}</span>
            <SubLine
              tag={<DateTag date={event.date} today={today} warn={warn} />}
              text={t.upcoming.statement(dayMonthShort(card.closing))}
            />
          </span>
          <Amount value={event.amount} warn={warn} />
          <ChevronRight
            className="text-soluk size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none"
            aria-hidden="true"
          />
        </summary>
        <ul className="bg-yuzey-2 text-soluk mx-2 mt-1 mb-1.5 list-none rounded-lg px-3 py-2 text-[13px]">
          {rows.map((r) => (
            <li key={r.key} className="flex items-baseline gap-3 py-0.5">
              <span className="min-w-0 flex-1 truncate" title={r.text}>
                {r.text}
              </span>
              <span className="shrink-0 whitespace-nowrap">
                {money(-r.amount, { signed: true })}
              </span>
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}

/** Tutar: hiç kırılmaz, hep satırın sağında kalır. */
function Amount({ value, warn }: { value: number; warn?: boolean }) {
  return (
    <span
      className={cn(
        "shrink-0 text-right font-bold whitespace-nowrap",
        warn ? "text-muhur-acik" : value > 0 && "text-yosun",
      )}
    >
      {money(value, { signed: true })}
    </span>
  );
}

function overdueSentence(list: ForecastEvent[]): string {
  const names = new Set(list.map((e) => e.name));
  const dates = list.map((e) => dayMonth(e.nominal).split(" ")[0]).join(", ");
  const month = dayMonth(list[0]!.nominal).split(" ")[1];
  return dictOf().upcoming.overdue(
    list.length,
    names.size === 1 ? [...names][0]! : null,
    dates,
    month ?? "",
  );
}

/** Sayılı tekrar (taksit) ise ", 3/6": kaçıncı nominal tekrar olduğu. */
function installmentNote(e: ForecastEvent, data: ScryeData): string {
  const item = data.items.find((i) => i.id === e.itemId);
  const count = item?.rule.count;
  if (!item || !count) return "";
  let index = 0;
  for (const nominal of nominalDates(item.rule)) {
    index++;
    if (nominal >= e.nominal || index >= count) break;
  }
  return `, ${index}/${count}`;
}
