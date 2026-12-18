/**
 * Ay sonu fazla harcama uyarısı (Faz 13, Lilith 12-18: "neye fazla harcama yaptıysak ay sonunda
 * uyarsın"). Defter'de ay görünümünde, ay kapanmışsa ya da son 3 gündeyse, kategori bütçesini
 * ya da son 3 ayın ortalamasını belirgin aşan kategoriler. Hesap `overspend.ts`'de.
 */
import { TriangleAlert } from "lucide-react";
import type { IsoDate } from "@/core";
import type { ScryeData } from "@/storage";
import { useT } from "@/i18n/react";
import { money, monthName } from "./model";
import { overspendDue, overspending, type Overspend } from "./overspend";

/** Uyarının gösterileceği ay: kapanmış aylar her zaman, bu ay yalnız son 3 gününde. */
export function overspendFor(data: ScryeData, month: string, today: IsoDate): Overspend[] {
  const thisMonth = today.slice(0, 7);
  if (month > thisMonth) return [];
  if (month === thisMonth && !overspendDue(month, today)) return [];
  return overspending(data.transactions, month, { budgets: data.config.budgets });
}

/** Açılışta bildirilecek ay: bu ayın son 3 günü ya da sonraki ayın ilk 7 günü; yoksa null. */
export function overspendNoticeMonth(today: IsoDate): string | null {
  const thisMonth = today.slice(0, 7);
  if (overspendDue(thisMonth, today)) return thisMonth;
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  return overspendDue(prev, today) ? prev : null;
}

export function OverspendCard({
  list,
  month,
  onCategories,
}: {
  list: readonly Overspend[];
  month: string;
  onCategories: () => void;
}) {
  const t = useT();
  const o = t.overspend;
  if (list.length === 0) return null;
  return (
    <section
      className="border-pirinc/40 bg-pirinc/8 mb-4 rounded-xl border px-4 py-3"
      aria-label={o.title(monthName(Number(month.slice(5, 7))))}
      data-testid="overspend"
    >
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 flex items-center gap-2 text-[15px] font-bold">
          <TriangleAlert className="text-pirinc size-4" aria-hidden />
          {o.title(monthName(Number(month.slice(5, 7))))}
        </h2>
        <button
          type="button"
          onClick={onCategories}
          className="text-pirinc cursor-pointer text-[13px] font-semibold underline-offset-4 hover:underline"
        >
          {o.seeCategories}
        </button>
      </div>
      <ul className="m-0 grid list-none gap-1 p-0">
        {list.slice(0, 5).map((x) => (
          <li key={x.category} className="flex flex-wrap items-baseline gap-x-2 text-[13.5px]">
            <span className="font-semibold">{x.category}</span>
            <span className="text-foreground font-semibold">{money(x.spent)}</span>
            <span className="text-soluk">
              {x.basis === "budget"
                ? o.overBudget(money(x.over), money(x.baseline))
                : o.overAverage(Math.round((x.ratio - 1) * 100), money(x.baseline))}
            </span>
          </li>
        ))}
      </ul>
      {list.length > 5 && <p className="text-soluk m-0 mt-1 text-xs">{o.more(list.length - 5)}</p>}
    </section>
  );
}
