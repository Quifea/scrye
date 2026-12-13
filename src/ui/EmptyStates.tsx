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
    <li className="grid grid-cols-[2.5rem_1fr] items-baseline gap-x-2">
      <span className="font-display text-pirinc text-[28px] leading-none italic">{n}</span>
      <div>
        <p className="font-display text-[22px] leading-snug">{title}</p>
        <p className="text-soluk mt-1 max-w-[56ch]">{help}</p>
      </div>
    </li>
  );
  return (
    <section className="mt-10 mb-6 max-w-3xl" data-testid="ledger-empty">
      <p className="font-display text-soluk mb-6 text-[21px] italic">{f.ledgerHello(nick)}</p>
      <ol className="m-0 grid list-none gap-6 p-0">
        {step(1, f.ledgerFirst, f.ledgerFirstHelp)}
        {step(
          2,
          onGoItems ? (
            <button
              type="button"
              onClick={onGoItems}
              className="text-pirinc inline-flex cursor-pointer items-baseline gap-2 text-left hover:underline focus-visible:outline-2"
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
      className="font-display mt-3.5 mb-6 max-w-[62ch] text-[21px] leading-snug italic"
      data-testid="almanac-empty"
    >
      {balance !== 0 && f.almanacHave(money(balance))}
      {onGoItems ? (
        <button
          type="button"
          onClick={onGoItems}
          className="text-pirinc cursor-pointer italic underline decoration-1 underline-offset-4 focus-visible:outline-2"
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
