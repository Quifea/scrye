/**
 * Defter > Hareketler: seçili ayın işlemleri gün başlıklarıyla. Ay gezgini ve sayfa başlığı
 * Defter'dedir; satıra tıklayınca işlem penceresi açılır. Hesap `ledger.ts` `monthMovements`.
 */
import type { ScryeData, Transaction } from "@/storage";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/react";
import { monthMovements } from "./ledger";
import { dayMonth, dayMonthWeekday, money } from "./model";

export function MonthMovements({
  data,
  month,
  onEditTx,
}: {
  data: ScryeData;
  month: string;
  onEditTx: (t: Transaction) => void;
}) {
  const tt = useT();
  const { income, expense, days } = monthMovements(data, month);

  return (
    <section aria-label={tt.ledgerTabs.movements} data-testid="ledger-movements">
      <p className="text-soluk mb-4">
        {tt.views.actualLead} <span className="text-yosun">{money(income, { signed: true })}</span>{" "}
        {tt.views.actualIncome} <span className="text-foreground">{money(-expense)}</span>{" "}
        {tt.views.actualExpense}
      </p>
      {days.length === 0 && <p className="text-soluk text-lg">{tt.views.noTx}</p>}
      <ul className="m-0 list-none p-0" data-testid="transactions">
        {days.map(({ date, txs }) => (
          <li key={date}>
            <div className="text-pirinc font-display mt-5 mb-1 text-base font-medium italic">
              {dayMonthWeekday(date)}
            </div>
            <ul className="m-0 list-none p-0">
              {txs.map((t) => {
                const item = t.itemId ? data.items.find((i) => i.id === t.itemId) : undefined;
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => onEditTx(t)}
                      className="hover:bg-sayfa flex w-full cursor-pointer items-baseline gap-2 px-2 py-1.5 text-left focus-visible:outline-2"
                    >
                      <span>
                        {item?.name ??
                          (t.note ||
                            t.category ||
                            (t.kind === "income" ? tt.common.income : tt.common.spending))}
                      </span>
                      {item && t.planned && (
                        <span className="text-soluk text-sm">
                          {tt.views.plannedOn(dayMonth(t.planned))}
                        </span>
                      )}
                      {!item && t.category && t.note && (
                        <span className="text-soluk text-sm">{t.category}</span>
                      )}
                      <span className="leader" aria-hidden="true" />
                      <span className={cn(t.kind === "income" && "text-yosun")}>
                        {money(t.kind === "income" ? t.amount : -t.amount, { signed: true })}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
