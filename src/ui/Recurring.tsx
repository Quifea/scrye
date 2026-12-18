/**
 * Düzenli: tekrarlı kalemler gruplarıyla (gelir, fatura, sabit gider, abonelik, taksit, tek
 * seferlik) ve karttaki taksitli alımlar. Üstte üç özet kartı (aylık gider, aylık gelir,
 * abonelikler); her grup bir tablo kartı: kalem, tekrar, sıradaki tarih, hesap, tutar; başlıkta
 * grubun aylık ve 12 aylık yükü. Hesaplar `ledger.ts`'de; bu dosya yalnız gösterir.
 */
import { Plus } from "lucide-react";
import type { IsoDate, ItemKind } from "@/core";
import type { IconStyle, ItemGroup, RuleItem, ScryeData } from "@/storage";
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
import type { PayMethod } from "./payMethod";
import { recurringIsEmpty } from "./firstRun";
import { useFeatures } from "./features";
import { ItemIcon } from "./ItemIcon";
import { resolveIcon } from "./iconStyle";
import { PAGE_PAD } from "./PageHead";
import { useRowMenu } from "./AppContextMenu";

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

const EXPENSE_GROUPS = ["bill", "regular", "subscription", "installment"] as const;

/**
 * Tablo ızgarası: kalem | tekrar | sıradaki | hesap | tutar. Dar kartta (kapsayıcı sorgusu)
 * yalnız kalem ve tutar kalır; tekrar ve sıradaki tarih kalemin alt satırına iner.
 */
const COLS =
  "grid grid-cols-[minmax(0,2.1fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_9.5rem] items-center gap-x-4 @max-[46rem]:grid-cols-[minmax(0,1fr)_8.5rem]";
const WIDE = "@max-[46rem]:hidden";

export function RecurringView({ data, today, onNew, onEdit }: Props) {
  const tt = useT();
  const rc = tt.recurring;
  const k = tt.takvim2;
  const rows = recurringList(data, today);
  const totals = groupTotals(rows);
  // Kartla taksitli alımlar yalnız kart özelliği açıkken (Ayarlar > Özellikler).
  const cards = useFeatures(data).cards;
  const purchases = cards ? cardInstallments(data, today) : [];
  const activePurchases = purchases.filter((p) => p.paid < p.count);
  const purchaseMonthly = activePurchases.reduce((s, p) => s + p.per, 0);
  const purchaseYearly = activePurchases.reduce(
    (sum, p) => sum + Math.min(p.remainingAmount, p.per * 12),
    0,
  );
  const monthlyCost = EXPENSE_GROUPS.reduce((s, g) => s + totals[g].monthly, 0) + purchaseMonthly;
  const yearlyCost = EXPENSE_GROUPS.reduce((s, g) => s + totals[g].yearly, 0) + purchaseYearly;
  const nothing = recurringIsEmpty(rows.length, purchases.length);
  const subs = totals.subscription;
  const income = totals.income.monthly;

  return (
    <div className={PAGE_PAD} data-testid="recurring">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h1 className="text-[30px] leading-tight font-bold tracking-[-0.02em]">{rc.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="bg-card h-9 rounded-full px-4 font-semibold"
            onClick={() => onNew("expense", "subscription")}
            data-testid="new-subscription"
          >
            <Plus /> {rc.newSubscription}
          </Button>
          <Button
            variant="outline"
            className="bg-card h-9 rounded-full px-4 font-semibold"
            onClick={() => onNew("expense", "installment")}
          >
            <Plus /> {rc.newInstallment}
          </Button>
          <Button
            className="h-9 rounded-full px-4 font-semibold"
            onClick={() => onNew("expense")}
            data-testid="new-item"
          >
            <Plus /> {rc.newRegular}
          </Button>
        </div>
      </div>

      {nothing ? (
        <p
          className="text-soluk mb-6 max-w-[62ch] text-[15px] leading-relaxed"
          data-testid="recurring-empty"
        >
          {tt.firstRun.recurringIntro}
        </p>
      ) : (
        <div
          className="mb-4 grid grid-cols-[1.25fr_1fr_1fr] gap-4 max-[900px]:grid-cols-1"
          data-testid="recurring-summary"
        >
          <Kpi
            hero
            label={k.kpiExpense}
            value={moneyShort(monthlyCost)}
            sub={k.kpiExpenseNote(moneyShort(yearlyCost))}
          />
          <Kpi
            label={k.kpiIncome}
            value={income > 0 ? moneyShort(income) : "—"}
            valueClass={income > 0 ? "text-yosun" : "text-soluk"}
            sub={
              income > 0 ? k.kpiNet(moneyShort(Math.max(0, income - monthlyCost))) : k.kpiIncomeNone
            }
          />
          <Kpi
            label={k.kpiSubs}
            value={subs.count > 0 ? moneyShort(subs.monthly) : "—"}
            valueClass={subs.count > 0 ? undefined : "text-soluk"}
            sub={
              subs.count > 0 ? k.kpiSubsNote(subs.count, moneyShort(subs.yearly)) : k.kpiSubsNone
            }
          />
        </div>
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
        const add = s.add
          ? () => {
              const [kind, group] = s.add!();
              onNew(kind, group);
            }
          : undefined;
        const count = t.count + (isInstallment ? activePurchases.length : 0);
        return (
          <section
            key={s.group}
            className="bg-card @container mb-4 rounded-xl border p-5 shadow-(--golge)"
            data-testid={`group-${s.group}`}
            aria-label={title}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 className="text-base font-bold tracking-[-0.01em]">{title}</h2>
              {count > 0 && (
                <span className="bg-yuzey-2 text-soluk rounded-full px-2 py-0.5 text-xs font-semibold">
                  {count}
                </span>
              )}
              {add && !showEmpty && (
                <button
                  type="button"
                  onClick={add}
                  className="text-soluk hover:text-foreground hover:border-pirinc cursor-pointer rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors"
                  aria-label={rc.addTo(title)}
                >
                  {rc.add}
                </button>
              )}
              <span className="flex-1" />
              {s.group !== "once" && count > 0 && (
                <span className="text-soluk text-[13px]">
                  <b className="text-foreground font-semibold">
                    {k.perMonth(moneyShort(t.monthly + (isInstallment ? purchaseMonthly : 0)))}
                  </b>
                  <span className="text-soluk-2 mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  {k.next12(moneyShort(t.yearly + (isInstallment ? purchaseYearly : 0)))}
                </span>
              )}
            </div>

            {showEmpty && (
              <p className="text-soluk mt-2 flex flex-wrap items-baseline gap-x-3 text-sm">
                {empty}
                {add && (
                  <button
                    type="button"
                    onClick={add}
                    className="text-pirinc cursor-pointer font-semibold hover:underline focus-visible:outline-2"
                    aria-label={rc.addTo(title)}
                    data-testid={`empty-add-${s.group}`}
                  >
                    {rc.add}
                  </button>
                )}
              </p>
            )}

            {(live.length > 0 || hasPurchases) && <TableHead />}
            {live.length > 0 && (
              <ul className="m-0 list-none p-0">
                {live.map((r) => (
                  <ItemLine
                    key={r.item.id}
                    row={r}
                    style={resolveIcon(r.item, data)}
                    onEdit={onEdit}
                    broken={isBroken(data, r.item)}
                  />
                ))}
              </ul>
            )}
            {hasPurchases && (
              <>
                <h3 className="text-soluk-2 mt-4 mb-1 px-2 text-[11.5px] font-bold tracking-[0.06em] uppercase">
                  {rc.cardPurchases}
                </h3>
                <ul className="m-0 list-none p-0" data-testid="card-installments">
                  {purchases.map((p) => (
                    <PurchaseLine key={p.tx.id} p={p} style={resolveIcon(p.tx, data)} />
                  ))}
                </ul>
              </>
            )}
            {ended.length > 0 && (
              <details className="mt-2">
                <summary className="text-soluk hover:text-foreground w-fit cursor-pointer rounded-sm px-2 text-[13px] font-semibold">
                  {rc.endedItems(ended.length)}
                </summary>
                <ul className="m-0 mt-1 list-none p-0 opacity-70">
                  {ended.map((r) => (
                    <ItemLine
                      key={r.item.id}
                      row={r}
                      style={resolveIcon(r.item, data)}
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

/** Özet kartı; `hero` temanın vurgu geçişli zemini (Monokrom gece'de sayı vurgu renginde). */
function Kpi({
  label,
  value,
  sub,
  hero,
  valueClass,
}: {
  label: string;
  value: string;
  sub: string;
  hero?: boolean;
  valueClass?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border px-5 py-4 shadow-(--golge)",
        hero ? "border-transparent bg-(image:--hero) text-(--hero-yazi)" : "bg-card",
      )}
    >
      <div className={cn("text-[13px] font-semibold", hero ? "opacity-80" : "text-soluk")}>
        {label}
      </div>
      <div
        className={cn(
          "mt-2 text-[27px] leading-tight font-bold tracking-[-0.02em]",
          hero && "in-data-[theme=gece]:text-pirinc",
          valueClass,
        )}
      >
        {value}
      </div>
      <div className={cn("mt-1 text-[12.5px]", hero ? "opacity-80" : "text-soluk")}>{sub}</div>
    </div>
  );
}

function TableHead() {
  const c = useT().takvim2.cols;
  return (
    <div
      className={cn(
        COLS,
        "text-soluk-2 mt-3 border-b px-2 pb-2 text-[11.5px] font-bold tracking-[0.06em] uppercase",
      )}
      aria-hidden="true"
    >
      <span>{c.item}</span>
      <span className={WIDE}>{c.rhythm}</span>
      <span className={WIDE}>{c.next}</span>
      <span className={WIDE}>{c.method}</span>
      <span className="text-right">{c.amount}</span>
    </div>
  );
}

function isBroken(data: ScryeData, item: RuleItem): boolean {
  return data.brokenFiles.some((f) => f.endsWith(`/${item.id}.md`));
}

/** Taksit ilerlemesi: her taksit için bir nokta; ödenenler dolu. */
function Pips({ paid, count }: { paid: number; count: number }) {
  const t = useT();
  if (count > 36) {
    return (
      <span className="text-soluk text-xs">
        {paid}/{count}
      </span>
    );
  }
  return (
    <span
      className="flex flex-wrap items-center gap-[3px]"
      role="img"
      aria-label={t.recurring.pips(count, paid)}
    >
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={cn("size-2 rounded-full", i < paid ? "bg-pirinc" : "bg-yuzey-2 border")}
        />
      ))}
    </span>
  );
}

/** Ödeme yolu hapı: Nakit / Kart / Kredi (hesap adı değil). */
function MethodChip({ method, income }: { method?: PayMethod; income?: boolean }) {
  const t = useT();
  if (!method) return <span className="text-soluk-2 text-xs">{t.takvim2.noMethod}</span>;
  return (
    <span
      className="text-soluk max-w-full truncate rounded-full border px-2.5 py-0.5 text-xs font-semibold"
      title={(income ? t.giris.incomeTitles : t.giris.methodTitles)[method]}
    >
      {t.giris.methods[method]}
    </span>
  );
}

/** Kalem hücresi: simge, ad, altında kategori; dar kartta tekrar ve sıradaki tarih de. */
function NameCell({
  icon,
  style,
  name,
  sub,
  narrow,
}: {
  icon: Group;
  style: IconStyle;
  name: string;
  sub?: string;
  narrow?: string;
}) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <ItemIcon kind={icon} style={style} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-[14.5px] font-semibold" title={name}>
          {name}
        </span>
        {sub && (
          <span className="text-soluk truncate text-xs" title={sub}>
            {sub}
          </span>
        )}
        {narrow && (
          <span className="text-soluk hidden truncate text-xs @max-[46rem]:block">{narrow}</span>
        )}
      </span>
    </span>
  );
}

function ItemLine({
  row,
  style,
  onEdit,
  broken,
}: {
  row: RecurringRow;
  style: IconStyle;
  onEdit: (i: RuleItem) => void;
  broken: boolean;
}) {
  const t = useT();
  const rc = t.recurring;
  const menu = useRowMenu();
  const { item } = row;
  const income = item.kind === "income";
  const count = item.rule.count;
  const rule = describeRule(item.rule);
  const next =
    row.status === "ended"
      ? t.common.ended
      : row.next
        ? `${row.status === "upcoming" ? rc.starts(dayMonth(row.next)) : dayMonth(row.next)}${
            row.nextAmount !== undefined && row.nextAmount !== item.amount
              ? ` (${moneyShort(row.nextAmount)})`
              : ""
          }`
        : "";
  const load = row.remaining
    ? rc.remaining(row.remaining.count, moneyShort(row.remaining.amount))
    : row.monthly && item.rule.freq !== "monthly"
      ? rc.monthlyApprox(moneyShort(row.monthly))
      : row.yearly
        ? rc.yearly(moneyShort(row.yearly))
        : "";
  return (
    <li
      className="border-cizgi/60 border-b last:border-b-0"
      onContextMenu={menu({ type: "item", item, broken })}
    >
      <button
        type="button"
        onClick={() => onEdit(item)}
        disabled={broken}
        className={cn(
          COLS,
          "hover:bg-yuzey-2 my-0.5 w-full cursor-pointer rounded-lg px-2 py-2.5 text-left transition-colors disabled:cursor-not-allowed",
        )}
        data-testid="recurring-row"
      >
        <NameCell
          icon={row.group}
          style={style}
          name={item.name}
          sub={item.category}
          narrow={[rule, next].filter(Boolean).join(" · ")}
        />
        <span className={cn("flex min-w-0 flex-col gap-1", WIDE)}>
          <span className="truncate text-[13px]" title={rule}>
            {rule}
          </span>
          {count && row.paidCount !== undefined ? (
            <Pips paid={row.paidCount} count={count} />
          ) : null}
        </span>
        <span
          className={cn(
            "text-[13px]",
            row.status === "upcoming" ? "text-uyari font-semibold" : "text-soluk",
            WIDE,
          )}
        >
          {next}
        </span>
        <span className={cn("flex min-w-0", WIDE)}>
          <MethodChip method={row.method} income={income} />
        </span>
        <span className="flex flex-col items-end">
          <span className={cn("text-[14.5px] font-bold whitespace-nowrap", income && "text-yosun")}>
            {money(income ? item.amount : -item.amount, { signed: true })}
          </span>
          {load && <span className="text-soluk text-xs whitespace-nowrap">{load}</span>}
        </span>
      </button>
    </li>
  );
}

function PurchaseLine({ p, style }: { p: InstallmentPurchase; style: IconStyle }) {
  const t = useT();
  const rc = t.recurring;
  const menu = useRowMenu();
  const done = p.paid >= p.count;
  const next = done ? t.common.ended : p.nextDue ? rc.nextStatement(dayMonth(p.nextDue)) : "";
  return (
    <li
      className={cn(
        COLS,
        "border-cizgi/60 border-b px-2 py-2.5 last:border-b-0",
        done && "opacity-60",
      )}
      data-testid="purchase-row"
      // Sağ tık: taksitli alımın kendisi (işlem) düzenlenir ya da silinir.
      onContextMenu={menu({ type: "tx", tx: p.tx, amount: -p.per, title: p.name })}
    >
      <NameCell
        icon="installment"
        style={style}
        name={p.name}
        sub={rc.purchase(fullDate(p.tx.date), moneyShort(p.total), p.count, dayMonth(p.lastDue))}
        narrow={next}
      />
      <span className={cn("flex min-w-0 flex-col gap-1", WIDE)}>
        <Pips paid={p.paid} count={p.count} />
      </span>
      <span className={cn("text-soluk text-[13px]", WIDE)}>{next}</span>
      <span className={cn("flex min-w-0", WIDE)}>
        <MethodChip method={p.method} />
      </span>
      <span className="flex flex-col items-end">
        <span className="text-[14.5px] font-bold whitespace-nowrap">{money(-p.per)}</span>
        {!done && (
          <span className="text-soluk text-xs whitespace-nowrap">
            {rc.remaining(p.count - p.paid, moneyShort(p.remainingAmount))}
          </span>
        )}
      </span>
    </li>
  );
}
