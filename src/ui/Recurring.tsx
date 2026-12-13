/**
 * Düzenli: tekrarlı kalemler gruplarıyla (gelir, fatura ve sabit gider, abonelik, taksit,
 * tek seferlik) ve karttaki taksitli alımlar. Her grubun aylık ve yıllık yükü.
 * Hesaplar `ledger.ts`'de; bu dosya yalnız gösterir.
 */
import { Plus } from "lucide-react";
import type { IsoDate, ItemKind } from "@/core";
import type { ItemGroup, RuleItem, ScryeData } from "@/storage";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  cardInstallments,
  groupTotals,
  recurringList,
  type Group,
  type InstallmentPurchase,
  type RecurringRow,
} from "./ledger";
import { dayMonth, describeRule, fullDate, money, moneyShort } from "./model";
import { useT } from "@/i18n/react";
import { recurringIsEmpty } from "./firstRun";
import { useFeatures } from "./features";
import { PAGE_PAD, PageHead } from "./PageHead";

interface Props {
  data: ScryeData;
  today: IsoDate;
  onNew: (kind: ItemKind, group?: ItemGroup) => void;
  onEdit: (item: RuleItem) => void;
}

/** Bölüm sırası; başlık ve boş metni sözlükte (`recurring.sections`). */
const SECTIONS: { group: Group; add?: () => [ItemKind, ItemGroup?] }[] = [
  { group: "income", add: () => ["income"] },
  { group: "bill", add: () => ["expense", "bill"] },
  { group: "regular", add: () => ["expense"] },
  { group: "subscription", add: () => ["expense", "subscription"] },
  { group: "installment", add: () => ["expense", "installment"] },
  { group: "once" },
];

export function RecurringView({ data, today, onNew, onEdit }: Props) {
  const tt = useT();
  const rc = tt.recurring;
  const rows = recurringList(data, today);
  const totals = groupTotals(rows);
  // Kartla taksitli alımlar yalnız kart özelliği açıkken (Ayarlar > Özellikler).
  const cards = useFeatures(data).cards;
  const purchases = cards ? cardInstallments(data, today) : [];
  const activePurchases = purchases.filter((p) => p.paid < p.count);
  const expenseMonthly =
    totals.bill.monthly +
    totals.regular.monthly +
    totals.subscription.monthly +
    totals.installment.monthly;
  const purchaseMonthly = activePurchases.reduce((s, p) => s + p.per, 0);
  const nothing = recurringIsEmpty(rows.length, purchases.length);

  return (
    <div className={cn("max-w-5xl", PAGE_PAD)} data-testid="recurring">
      <PageHead title={rc.title} className="mb-3">
        <Button
          variant="outline"
          onClick={() => onNew("expense", "subscription")}
          data-testid="new-subscription"
        >
          <Plus /> {rc.newSubscription}
        </Button>
        <Button variant="outline" onClick={() => onNew("expense", "installment")}>
          <Plus /> {rc.newInstallment}
        </Button>
        <Button onClick={() => onNew("expense")} data-testid="new-item">
          <Plus /> {rc.newRegular}
        </Button>
      </PageHead>
      {nothing ? (
        <p
          className="font-display mb-8 max-w-[62ch] text-[21px] leading-snug"
          data-testid="recurring-empty"
        >
          {tt.firstRun.recurringIntro}
        </p>
      ) : (
        <p
          className="font-display mb-8 max-w-[70ch] text-[21px] leading-snug"
          data-testid="recurring-summary"
        >
          {rc.summary(moneyShort(expenseMonthly + purchaseMonthly))}
          {totals.income.monthly > 0 && rc.summaryIncome(moneyShort(totals.income.monthly))}.
          {totals.subscription.count > 0 && (
            <span className="text-soluk">
              {rc.summarySubs(
                moneyShort(totals.subscription.monthly),
                totals.subscription.count,
                moneyShort(totals.subscription.yearly),
              )}
            </span>
          )}
        </p>
      )}

      {SECTIONS.map((s) => {
        const list = rows.filter((r) => r.group === s.group);
        const live = list.filter((r) => r.status !== "ended");
        const ended = list.filter((r) => r.status === "ended");
        const t = totals[s.group];
        const { title, empty } = rc.sections[s.group];
        const isInstallment = s.group === "installment";
        if (s.group === "once" && list.length === 0) return null;
        const hasPurchases = isInstallment && purchases.length > 0;
        // Boş grupta "+ ekle" başlıkta değil, ne işe yaradığını anlatan satırın yanında.
        const showEmpty = live.length === 0 && !hasPurchases && !!empty;
        return (
          <section key={s.group} className="mb-10" data-testid={`group-${s.group}`}>
            <div className="mb-1 flex items-baseline gap-3 border-b pb-1">
              <h2 className="font-display text-pirinc text-[26px] font-medium italic">{title}</h2>
              {s.add && !showEmpty && (
                <button
                  type="button"
                  onClick={() => {
                    const [kind, group] = s.add!();
                    onNew(kind, group);
                  }}
                  className="text-soluk hover:text-foreground cursor-pointer rounded-sm text-sm"
                  aria-label={rc.addTo(title)}
                >
                  {rc.add}
                </button>
              )}
              <span className="flex-1" />
              {s.group !== "once" && t.count + (isInstallment ? activePurchases.length : 0) > 0 && (
                <span className="text-soluk text-sm">
                  {rc.perMonth}{" "}
                  <span className="text-foreground">
                    {moneyShort(t.monthly + (isInstallment ? purchaseMonthly : 0))}
                  </span>
                  {rc.next12}{" "}
                  {moneyShort(
                    t.yearly +
                      (isInstallment
                        ? activePurchases.reduce(
                            (sum, p) => sum + Math.min(p.remainingAmount, p.per * 12),
                            0,
                          )
                        : 0),
                  )}
                </span>
              )}
            </div>
            {showEmpty && (
              <p className="text-soluk flex flex-wrap items-baseline gap-x-3 py-3">
                {empty}
                {s.add && (
                  <button
                    type="button"
                    onClick={() => {
                      const [kind, group] = s.add!();
                      onNew(kind, group);
                    }}
                    className="text-pirinc cursor-pointer hover:underline focus-visible:outline-2"
                    aria-label={rc.addTo(title)}
                    data-testid={`empty-add-${s.group}`}
                  >
                    {rc.add}
                  </button>
                )}
              </p>
            )}
            <ul className="m-0 list-none p-0">
              {live.map((r) => (
                <ItemLine key={r.item.id} row={r} onEdit={onEdit} broken={isBroken(data, r.item)} />
              ))}
            </ul>
            {hasPurchases && (
              <>
                <h3 className="text-soluk mt-4 mb-1 text-sm">{rc.cardPurchases}</h3>
                <ul className="m-0 list-none p-0" data-testid="card-installments">
                  {purchases.map((p) => (
                    <PurchaseLine key={p.tx.id} p={p} />
                  ))}
                </ul>
              </>
            )}
            {ended.length > 0 && (
              <details className="mt-2">
                <summary className="text-soluk cursor-pointer text-sm">
                  {rc.endedItems(ended.length)}
                </summary>
                <ul className="m-0 list-none p-0 opacity-70">
                  {ended.map((r) => (
                    <ItemLine
                      key={r.item.id}
                      row={r}
                      onEdit={onEdit}
                      broken={isBroken(data, r.item)}
                    />
                  ))}
                </ul>
              </details>
            )}
          </section>
        );
      })}
    </div>
  );
}

/**
 * Kalem satırı ızgarası: ad | sıradaki tarih | tutar; altında kural | ilerleme | aylık-yıllık yük.
 * Sağ sütun sabit genişlikte, iki satırın tutarları aynı sağ kenarda biter.
 */
const ROW = "grid grid-cols-[minmax(0,1fr)_auto_8.5rem] items-baseline gap-x-5 gap-y-0.5 py-3";

/** Ad ve yanında küçük, noktayla ayrılmış ek bilgi (kategori · hesap). */
function NameLine({ name, meta }: { name: string; meta: (string | undefined)[] }) {
  const extra = meta.filter(Boolean).join(" · ");
  return (
    <span className="min-w-0 text-[17px]">
      {name}
      {extra && <span className="text-soluk ml-2 text-sm">{extra}</span>}
    </span>
  );
}

function isBroken(data: ScryeData, item: RuleItem): boolean {
  return data.brokenFiles.some((f) => f.endsWith(`/${item.id}.md`));
}

/** Taksit ilerlemesi: her taksit için bir çentik; ödenenler dolu. */
function Pips({ paid, count }: { paid: number; count: number }) {
  const t = useT();
  if (count > 36) {
    return (
      <span className="text-soluk text-sm">
        {paid}/{count}
      </span>
    );
  }
  return (
    <span
      className="flex items-center gap-[3px]"
      role="img"
      aria-label={t.recurring.pips(count, paid)}
    >
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={cn("h-3 w-1.5 rounded-[1px]", i < paid ? "bg-[var(--pirinc)]" : "bg-cizgi")}
        />
      ))}
    </span>
  );
}

function ItemLine({
  row,
  onEdit,
  broken,
}: {
  row: RecurringRow;
  onEdit: (i: RuleItem) => void;
  broken: boolean;
}) {
  const t = useT();
  const rc = t.recurring;
  const { item } = row;
  const income = item.kind === "income";
  const count = item.rule.count;
  return (
    <li className="border-b">
      <button
        type="button"
        onClick={() => onEdit(item)}
        disabled={broken}
        className={cn(
          ROW,
          "hover:bg-sayfa -mx-2 w-[calc(100%+1rem)] cursor-pointer rounded-sm px-2 text-left disabled:cursor-not-allowed",
        )}
        data-testid="recurring-row"
      >
        <NameLine name={item.name} meta={[item.category, row.accountName]} />
        <span className="text-soluk text-right text-sm">
          {row.status === "ended"
            ? t.common.ended
            : row.next
              ? `${(row.status === "upcoming" ? rc.starts : t.common.next)(dayMonth(row.next))}${
                  row.nextAmount !== undefined && row.nextAmount !== item.amount
                    ? ` (${moneyShort(row.nextAmount)})`
                    : ""
                }`
              : ""}
        </span>
        <span className={cn("text-right", income && "text-yosun")}>
          {money(income ? item.amount : -item.amount, { signed: true })}
        </span>
        <span className="text-soluk text-sm">{describeRule(item.rule)}</span>
        <span className="text-soluk flex justify-end text-sm">
          {count && row.paidCount !== undefined ? (
            <Pips paid={row.paidCount} count={count} />
          ) : null}
        </span>
        <span className="text-soluk text-right text-sm">
          {row.remaining
            ? rc.remaining(row.remaining.count, moneyShort(row.remaining.amount))
            : row.monthly && item.rule.freq !== "monthly"
              ? rc.monthlyApprox(moneyShort(row.monthly))
              : row.yearly
                ? rc.yearly(moneyShort(row.yearly))
                : ""}
        </span>
      </button>
    </li>
  );
}

function PurchaseLine({ p }: { p: InstallmentPurchase }) {
  const t = useT();
  const rc = t.recurring;
  const done = p.paid >= p.count;
  return (
    <li className={cn(ROW, "border-b", done && "opacity-60")} data-testid="purchase-row">
      <NameLine name={p.name} meta={[p.accountName]} />
      <span className="text-soluk text-right text-sm">
        {done ? t.common.ended : p.nextDue ? rc.nextStatement(dayMonth(p.nextDue)) : ""}
      </span>
      <span className="text-right">{money(-p.per)}</span>
      <span className="text-soluk text-sm">
        {rc.purchase(fullDate(p.tx.date), moneyShort(p.total), p.count, dayMonth(p.lastDue))}
      </span>
      <span className="flex justify-end">
        <Pips paid={p.paid} count={p.count} />
      </span>
      <span className="text-soluk text-right text-sm">
        {done ? "" : rc.remaining(p.count - p.paid, moneyShort(p.remainingAmount))}
      </span>
    </li>
  );
}
