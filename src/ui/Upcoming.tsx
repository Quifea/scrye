/**
 * Sağ panel: işaretlenmemiş geçmiş kalemler ve önümüzdeki günler, defter düzeninde.
 * Kutucuk tek tıkla "ödendi/geldi" işaretler; ada tıklamak tutarı düzeltme penceresini açar.
 */
import { nominalDates, type Forecast, type ForecastEvent, type IsoDate } from "@/core";
import type { ScryeData } from "@/storage";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { dayMonth, dayMonthWeekday, money } from "./model";

const LIMIT = 9;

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
  const overdue = forecast.overdue;
  const upcoming: ForecastEvent[] = [];
  for (const day of forecast.days) {
    for (const e of day.events) if (!e.overdue) upcoming.push(e);
    if (upcoming.length >= LIMIT) break;
  }
  const groups = new Map<IsoDate, ForecastEvent[]>();
  for (const e of upcoming.slice(0, LIMIT)) groups.set(e.date, [...(groups.get(e.date) ?? []), e]);
  const neg = forecast.firstNegativeDay;

  return (
    <aside
      className="border-l pl-6 max-[1000px]:border-l-0 max-[1000px]:pl-0 xl:pl-8"
      aria-label="Önümüzdeki günler"
    >
      <h2 className="font-display mt-1 mb-3 text-[26px] font-medium">Önümüzdeki günler</h2>

      {overdue.length > 0 && (
        <div
          className="bg-sayfa border-muhur mb-5 rounded-r-md border-l-[3px] px-3.5 py-3 text-[15px]"
          data-testid="overdue"
        >
          <p>{overdueSentence(overdue)}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onPay(overdue)}
              data-testid="pay-overdue"
            >
              {overdue.length > 1 ? "Hepsini işaretle" : "İşaretle"}
            </Button>
            {overdue.length > 1 &&
              overdue.slice(0, 3).map((e) => (
                <Button
                  key={e.itemId + e.nominal}
                  variant="ghost"
                  size="sm"
                  onClick={() => onEditPay(e)}
                >
                  {dayMonth(e.nominal)}
                </Button>
              ))}
          </div>
        </div>
      )}

      {groups.size === 0 && (
        <p className="text-soluk">
          Yaklaşan planlı kalem yok. Kira, maaş ya da abonelik gibi tekrarlananları Kalemler'den
          ekleyebilirsin.
        </p>
      )}

      <ul className="m-0 list-none p-0" data-testid="upcoming">
        {[...groups].map(([date, events]) => (
          <li key={date}>
            <div className="text-pirinc font-display mt-4 mb-1 text-base font-medium italic">
              {dayMonthWeekday(date)}
            </div>
            <ul className="m-0 list-none p-0">
              {events.map((e) => {
                const warn = neg !== null && date === neg;
                return (
                  <li
                    key={e.itemId + e.nominal}
                    className={cn(
                      "flex items-baseline gap-2 py-1",
                      e.amount > 0 && "text-yosun",
                      warn && "text-muhur-acik",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="accent-pirinc size-[15px] shrink-0 self-center"
                      aria-label={`${e.name}, ${dayMonth(e.date)}: ${e.amount > 0 ? "geldi" : "ödendi"} olarak işaretle`}
                      onChange={() => onPay([e])}
                      checked={false}
                      data-testid="pay-checkbox"
                    />
                    <button
                      type="button"
                      className="cursor-pointer text-left hover:underline focus-visible:underline"
                      onClick={() => onEditPay(e)}
                      title="Tutarı ya da tarihi düzeltip işaretle"
                    >
                      {e.name}
                      {installmentNote(e, data)}
                    </button>
                    <span className="leader" aria-hidden="true" />
                    <span>{money(e.amount, { signed: true })}</span>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </aside>
  );
}

function overdueSentence(list: ForecastEvent[]): string {
  const names = new Set(list.map((e) => e.name));
  const dates = list.map((e) => dayMonth(e.nominal).split(" ")[0]).join(", ");
  const month = dayMonth(list[0]!.nominal).split(" ")[1];
  const what = names.size === 1 ? `${[...names][0]} ödemesi` : "kalem";
  return `${list.length} ${what} işaretlenmedi (${dates} ${month}). Gider olarak bugüne yazıldı; ödediysen işaretle.`;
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
