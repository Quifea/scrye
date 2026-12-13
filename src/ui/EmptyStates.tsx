/**
 * Boş durumlar: hiç veri yokken tablo ve grafik yerine kısa yönlendirmeler. Hangisinin
 * gösterileceğine `firstRun.ts` karar verir.
 */
import { ArrowRight } from "lucide-react";
import type { Kurus } from "@/core";
import { useT } from "@/i18n/react";
import { money } from "./model";

/** Boş Defter: hızlı girişin altında iki adım; ikincisi Düzenli'ye götürür. */
export function LedgerEmpty({ nick, onGoItems }: { nick?: string; onGoItems?: () => void }) {
  const f = useT().firstRun;
  const step = (n: number, title: React.ReactNode, help: string) => (
    <li className="grid grid-cols-[2.25rem_1fr] items-start gap-x-3">
      <span className="bg-pirinc/12 text-pirinc grid size-9 place-items-center rounded-full text-sm font-bold">
        {n}
      </span>
      <div className="pt-1.5">
        <p className="text-[17px] leading-snug font-semibold">{title}</p>
        <p className="text-soluk mt-1 max-w-[56ch] text-sm leading-relaxed">{help}</p>
      </div>
    </li>
  );
  return (
    <section
      className="bg-card mt-6 mb-6 max-w-3xl rounded-xl border p-6 shadow-(--golge)"
      data-testid="ledger-empty"
    >
      <p className="mb-6 text-lg font-bold tracking-tight">{f.ledgerHello(nick)}</p>
      <ol className="m-0 grid list-none gap-6 p-0">
        {step(1, f.ledgerFirst, f.ledgerFirstHelp)}
        {step(
          2,
          onGoItems ? (
            <button
              type="button"
              onClick={onGoItems}
              className="text-pirinc inline-flex cursor-pointer items-baseline gap-2 rounded-sm text-left underline-offset-4 hover:underline focus-visible:outline-2"
              data-testid="ledger-empty-recurring"
            >
              {f.ledgerSecond}
              <ArrowRight className="size-4 self-center" />
            </button>
          ) : (
            f.ledgerSecond
          ),
          f.ledgerSecondHelp,
        )}
      </ol>
    </section>
  );
}

/** Boş Takvim: tahmin cümlesi, ufuk çizgisi ve kartlar yerine tek cümle. */
export function AlmanacEmpty({ balance, onGoItems }: { balance: Kurus; onGoItems?: () => void }) {
  const f = useT().firstRun;
  return (
    <p
      className="mt-3.5 mb-6 max-w-[62ch] text-lg leading-snug font-medium"
      data-testid="almanac-empty"
    >
      {balance !== 0 && f.almanacHave(money(balance))}
      {onGoItems ? (
        <button
          type="button"
          onClick={onGoItems}
          className="text-pirinc cursor-pointer rounded-sm font-semibold underline decoration-1 underline-offset-4 focus-visible:outline-2"
          data-testid="almanac-empty-recurring"
        >
          {f.almanacLink}
        </button>
      ) : (
        f.almanacLink
      )}
      {f.almanacAfter}
    </p>
  );
}
