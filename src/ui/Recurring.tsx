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

interface Props {
  data: ScryeData;
  today: IsoDate;
  onNew: (kind: ItemKind, group?: ItemGroup) => void;
  onEdit: (item: RuleItem) => void;
}

const SECTIONS: {
  group: Group;
  title: string;
  empty: string;
  add?: () => [ItemKind, ItemGroup?];
}[] = [
  {
    group: "income",
    title: "Gelirler",
    empty: "Maaş, kira geliri, burs gibi düzenli gelirlerini ekle.",
    add: () => ["income"],
  },
  {
    group: "bill",
    title: "Faturalar",
    empty: "Elektrik, su, doğalgaz, internet, telefon faturası.",
    add: () => ["expense", "bill"],
  },
  {
    group: "regular",
    title: "Sabit giderler",
    empty: "Kira, aidat, okul taksidi gibi her ay aynı giden ödemeler.",
    add: () => ["expense"],
  },
  {
    group: "subscription",
    title: "Abonelikler",
    empty: "Müzik, film, oyun, bulut depolama… Nereye ne ödediğini burada gör.",
    add: () => ["expense", "subscription"],
  },
  {
    group: "installment",
    title: "Taksitler ve krediler",
    empty: "Kaç taksit kaldığını, ne zaman biteceğini burada gör.",
    add: () => ["expense", "installment"],
  },
  { group: "once", title: "Tek seferlik", empty: "" },
];

export function RecurringView({ data, today, onNew, onEdit }: Props) {
  const rows = recurringList(data, today);
  const totals = groupTotals(rows);
  const purchases = cardInstallments(data, today);
  const activePurchases = purchases.filter((p) => p.paid < p.count);
  const expenseMonthly =
    totals.bill.monthly +
    totals.regular.monthly +
    totals.subscription.monthly +
    totals.installment.monthly;
  const purchaseMonthly = activePurchases.reduce((s, p) => s + p.per, 0);

  return (
    <div className="max-w-5xl px-8 pt-7 pb-12" data-testid="recurring">
      <div className="mb-3 flex flex-wrap items-baseline gap-4">
        <h1 className="font-display text-[44px] leading-none font-medium">Düzenli</h1>
        <div className="flex flex-1 flex-wrap justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => onNew("expense", "subscription")}
            data-testid="new-subscription"
          >
            <Plus /> Abonelik
          </Button>
          <Button variant="outline" onClick={() => onNew("expense", "installment")}>
            <Plus /> Taksit
          </Button>
          <Button onClick={() => onNew("expense")} data-testid="new-item">
            <Plus /> Sabit gider
          </Button>
        </div>
      </div>
      <p
        className="font-display mb-8 max-w-[70ch] text-[21px] leading-snug"
        data-testid="recurring-summary"
      >
        Düzenli giderlerin ayda {moneyShort(expenseMonthly + purchaseMonthly)}
        {totals.income.monthly > 0 && (
          <>, düzenli gelirin ayda {moneyShort(totals.income.monthly)}</>
        )}
        .
        {totals.subscription.count > 0 && (
          <span className="text-soluk">
            {" "}
            Bunun {moneyShort(totals.subscription.monthly)} kadarı {totals.subscription.count}{" "}
            abonelik; yılda {moneyShort(totals.subscription.yearly)} eder.
          </span>
        )}
      </p>

      {SECTIONS.map((s) => {
        const list = rows.filter((r) => r.group === s.group);
        const live = list.filter((r) => r.status !== "ended");
        const ended = list.filter((r) => r.status === "ended");
        const t = totals[s.group];
        const isInstallment = s.group === "installment";
        if (s.group === "once" && list.length === 0) return null;
        const hasPurchases = isInstallment && purchases.length > 0;
        return (
          <section key={s.group} className="mb-10" data-testid={`group-${s.group}`}>
            <div className="mb-1 flex items-baseline gap-3 border-b pb-1">
              <h2 className="font-display text-pirinc text-[26px] font-medium italic">{s.title}</h2>
              {s.add && (
                <button
                  type="button"
                  onClick={() => {
                    const [kind, group] = s.add!();
                    onNew(kind, group);
                  }}
                  className="text-soluk hover:text-foreground cursor-pointer text-sm focus-visible:outline-2"
                  aria-label={`${s.title}: yeni ekle`}
                >
                  + ekle
                </button>
              )}
              <span className="flex-1" />
              {s.group !== "once" && t.count + (isInstallment ? activePurchases.length : 0) > 0 && (
                <span className="text-soluk text-sm">
                  ayda{" "}
                  <span className="text-foreground">
                    {moneyShort(t.monthly + (isInstallment ? purchaseMonthly : 0))}
                  </span>
                  , önümüzdeki 12 ayda{" "}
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
            {live.length === 0 && !hasPurchases && s.empty && (
              <p className="text-soluk py-3">{s.empty}</p>
            )}
            <ul className="m-0 list-none p-0">
              {live.map((r) => (
                <ItemLine key={r.item.id} row={r} onEdit={onEdit} broken={isBroken(data, r.item)} />
              ))}
            </ul>
            {hasPurchases && (
              <>
                <h3 className="text-soluk mt-4 mb-1 text-sm">Kartla taksitli alımlar</h3>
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
                  Biten {ended.length} kalem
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

function isBroken(data: ScryeData, item: RuleItem): boolean {
  return data.brokenFiles.some((f) => f.endsWith(`/${item.id}.md`));
}

/** Taksit ilerlemesi: her taksit için bir çentik; ödenenler dolu. */
function Pips({ paid, count }: { paid: number; count: number }) {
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
      aria-label={`${count} taksitten ${paid} tanesi ödendi`}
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
  const { item } = row;
  const income = item.kind === "income";
  const count = item.rule.count;
  return (
    <li className="border-b">
      <button
        type="button"
        onClick={() => onEdit(item)}
        disabled={broken}
        className="hover:bg-sayfa grid w-full cursor-pointer grid-cols-[1fr_auto_8.5rem] items-baseline gap-x-5 px-2 py-3 text-left focus-visible:outline-2 disabled:cursor-not-allowed"
        data-testid="recurring-row"
      >
        <span className="text-[17px]">
          {item.name}
          {item.category && <span className="text-soluk ml-2 text-sm">{item.category}</span>}
          {row.accountName && <span className="text-soluk ml-2 text-sm">· {row.accountName}</span>}
        </span>
        <span className="text-soluk text-right text-sm">
          {row.status === "ended"
            ? "Bitti"
            : row.next
              ? `${row.status === "upcoming" ? "Başlıyor" : "Sıradaki"}: ${dayMonth(row.next)}${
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
            ? `${row.remaining.count} kaldı, ${moneyShort(row.remaining.amount)}`
            : row.monthly && item.rule.freq !== "monthly"
              ? `ayda ~${moneyShort(row.monthly)}`
              : row.yearly
                ? `yılda ${moneyShort(row.yearly)}`
                : ""}
        </span>
      </button>
    </li>
  );
}

function PurchaseLine({ p }: { p: InstallmentPurchase }) {
  const done = p.paid >= p.count;
  return (
    <li
      className={cn(
        "grid grid-cols-[1fr_auto_8.5rem] items-baseline gap-x-5 border-b px-2 py-3",
        done && "opacity-60",
      )}
      data-testid="purchase-row"
    >
      <span className="text-[17px]">
        {p.name}
        {p.accountName && <span className="text-soluk ml-2 text-sm">· {p.accountName}</span>}
      </span>
      <span className="text-soluk text-right text-sm">
        {done ? "Bitti" : p.nextDue ? `Sıradaki ekstre: ${dayMonth(p.nextDue)}` : ""}
      </span>
      <span className="text-right">{money(-p.per)}</span>
      <span className="text-soluk text-sm">
        {fullDate(p.tx.date)} alındı, toplam {moneyShort(p.total)}, {p.count} taksit; son{" "}
        {dayMonth(p.lastDue)}
      </span>
      <span className="flex justify-end">
        <Pips paid={p.paid} count={p.count} />
      </span>
      <span className="text-soluk text-right text-sm">
        {done ? "" : `${p.count - p.paid} kaldı, ${moneyShort(p.remainingAmount)}`}
      </span>
    </li>
  );
}
