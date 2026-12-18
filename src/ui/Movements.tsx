/**
 * Defter > Hareketler: seçili ayın kayıtlı işlemleri ve ödenmemiş planlı kalemleri, güne göre.
 * Bekleyenler en üstte ("Önümüzdeki günler"), sonra gerçekleşenler en yeni gün önce; her günün
 * neti sağda. Kayıtlı işleme tıklayınca düzenleme penceresi açılır; günü gelmiş planlı tekrarda
 * Takvim'deki gibi "Ödendi/Geldi" düğmesi durur; sağ tık menüsü düzenle, sil, "ödendi" ve tutarı
 * kopyala (AppContextMenu). Hesap `ledger.ts` `monthFeed` (Defter'in ay tablosuyla aynı sayım);
 * renkler `monthSummary.ts` `categoryColors`.
 */
import { useMemo } from "react";
import { addDays, type IsoDate, type Kurus } from "@/core";
import type { ScryeData, Transaction } from "@/storage";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/react";
import { Check } from "lucide-react";
import {
  categoryLabel,
  feedPayable,
  filterFeed,
  monthFeed,
  UNCATEGORIZED,
  type FeedEntry,
  type FeedFilter,
} from "./ledger";
import { categoryColors } from "./monthSummary";
import { chosenColors, resolveIcon } from "./iconStyle";
import { categoriesOf, dayMonth, dayMonthWeekday, money } from "./model";
import { CategoryBadge, PayChip } from "./ledgerUi";
import { monthTense } from "./dashboard";
import { useRowMenu, type RowTarget } from "./AppContextMenu";

export function MonthMovements({
  data,
  month,
  today,
  filter,
  onEditTx,
  onPay,
}: {
  data: ScryeData;
  month: string;
  today: IsoDate;
  filter: FeedFilter;
  onEditTx: (t: Transaction) => void;
  /** Günü gelmiş planlı tekrarı tek tıkla "Ödendi/Geldi" yapar; yoksa (salt okunur) düğme yok. */
  onPay?: (e: FeedEntry) => void;
}) {
  const t = useT();
  const d = t.defter2;
  const menu = useRowMenu();
  const feed = useMemo(() => monthFeed(data, month, today), [data, month, today]);
  // Renk ay içinde görünen tüm kategorilere göre verilir: süzgeç değişince renk değişmez.
  const colors = useMemo(() => {
    const seen = [...feed.planned, ...feed.days.flatMap((x) => x.entries)].map((e) => e.category);
    return categoryColors(categoriesOf(data), seen, chosenColors(data));
  }, [data, feed]);
  const colorOf = (c: string) => colors.get(c.toLocaleLowerCase("tr")) ?? -1;
  const { planned, plannedNet, days } = filterFeed(feed, filter);

  const tense = monthTense(month, today);
  const plannedTitle =
    tense === "past" ? d.unpaidGroup : tense === "future" ? d.plannedGroup : d.upcoming;
  const yesterday = addDays(today, -1);
  const dayTitle = (date: IsoDate) =>
    date === today
      ? d.todayHead(dayMonth(date))
      : date === yesterday
        ? d.yesterdayHead(dayMonth(date))
        : dayMonthWeekday(date).replace(",", " ·");
  const empty = planned.length === 0 && days.length === 0;

  const row = (e: FeedEntry) => {
    const isPlanned = e.status !== "done";
    const title =
      e.name ||
      (e.category === UNCATEGORIZED
        ? e.kind === "income"
          ? t.common.income
          : t.common.spending
        : e.category);
    const sub = [
      categoryLabel(e.category),
      e.part && d.part(e.part),
      !e.tx && e.status === "done" && d.autoCard,
    ]
      .filter(Boolean)
      .join(" · ");
    const amount = money(e.amount, { signed: true });
    const payable = onPay !== undefined && feedPayable(e, today);
    const body = (
      <>
        <CategoryBadge
          category={e.category}
          color={colorOf(e.category)}
          style={resolveIcon({ itemId: e.itemId ?? e.tx?.itemId, category: e.category }, data)}
          muted={isPlanned}
        />
        <span className="min-w-0">
          <span
            className={cn(
              "flex min-w-0 items-baseline gap-1.5 text-[14.5px] font-semibold",
              isPlanned && "text-soluk",
            )}
          >
            <span className="truncate">{title}</span>
            {isPlanned && (
              <span
                className={cn(
                  "shrink-0 text-[11px] font-bold whitespace-nowrap",
                  e.status === "overdue" ? "text-muhur-acik" : "text-uyari",
                )}
              >
                {e.status === "overdue" ? d.overdue(dayMonth(e.date)) : dayMonth(e.date)}
              </span>
            )}
          </span>
          <span className="text-soluk block truncate text-[12.5px]">{sub}</span>
        </span>
        <PayChip accounts={data.accounts} accountId={e.accountId} />
        {payable && (
          <button
            type="button"
            onClick={() => onPay!(e)}
            className="bg-pirinc text-vurgu-yazi inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 text-xs font-semibold transition-opacity hover:opacity-90 focus-visible:outline-2"
            aria-label={t.takvim2.payAria(title, e.kind === "income")}
            data-testid="ledger-pay"
          >
            <Check className="size-3.5" strokeWidth={2.6} />
            {t.takvim2.pay(e.kind === "income")}
          </button>
        )}
        <span
          className={cn(
            "min-w-26 text-right text-[15px] font-bold whitespace-nowrap",
            // Gelir tema vurgusunda, gider düz metin (işareti yeter; kırmızı yalnız uyarı için);
            // bekleyen satır soluk kalır.
            isPlanned ? "text-soluk" : e.amount > 0 ? "text-yosun" : "text-foreground",
          )}
        >
          {amount}
        </span>
      </>
    );
    // Sağ tık: kayıtlı işlem ya da düzenli kalemin tekrarı (ödenmemişse "ödendi" de).
    const target: RowTarget = e.tx
      ? { type: "tx", tx: e.tx, amount: e.amount, title }
      : {
          type: "planned",
          amount: e.amount,
          income: e.kind === "income",
          itemId: e.itemId,
          nominal: e.status !== "done" ? e.key.slice(e.key.indexOf("|") + 1) : undefined,
          title,
        };
    const cls = cn(
      "-mx-2 grid w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2 text-left",
      payable
        ? "grid-cols-[38px_minmax(0,1fr)_auto_auto_auto]"
        : "grid-cols-[38px_minmax(0,1fr)_auto_auto]",
    );
    return (
      <li key={e.key} onContextMenu={menu(target)}>
        {e.tx ? (
          <button
            type="button"
            onClick={() => onEditTx(e.tx!)}
            aria-label={`${d.edit(title)}, ${amount}`}
            className={cn(cls, "hover:bg-yuzey-2 cursor-pointer transition-colors")}
          >
            {body}
          </button>
        ) : (
          <div className={cls}>{body}</div>
        )}
      </li>
    );
  };

  const group = (key: string, title: string, net: Kurus, entries: FeedEntry[], testId?: string) => (
    <li key={key}>
      <div className="text-soluk-2 flex items-baseline justify-between gap-3 pt-3.5 pb-1.5 text-xs font-bold">
        <span className="tracking-[0.06em] uppercase">{title}</span>
        <span className="font-semibold whitespace-nowrap">{money(net, { signed: true })}</span>
      </div>
      <ul className="m-0 list-none p-0" data-testid={testId}>
        {entries.map(row)}
      </ul>
    </li>
  );

  return (
    <div data-testid="ledger-movements">
      {empty && (
        <p className="text-soluk py-8 text-center">
          {filter === "all" ? d.noMovements : d.noMatch}
        </p>
      )}
      <ul className="m-0 -mt-2 list-none p-0" data-testid="transactions">
        {planned.length > 0 &&
          group("planned", plannedTitle, plannedNet, planned, "ledger-planned")}
        {days.map((day) =>
          group(
            day.date,
            dayTitle(day.date),
            day.net,
            day.entries,
            day.date === today ? "today-list" : undefined,
          ),
        )}
      </ul>
    </div>
  );
}
