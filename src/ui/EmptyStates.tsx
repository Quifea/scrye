/**
 * Empty-state cards replace tables and charts when there is no data. See `firstRun.ts` for
 * selection and `LedgerView.tsx` for the ledger card.
 */
import type { Kurus } from "@/core";
import { useT } from "@/i18n/react";
import { Card } from "./ledgerUi";
import { money } from "./model";

/** A single card replaces the forecast summary, chart, and cards in an empty calendar. */
export function AlmanacEmpty({ balance, onGoItems }: { balance: Kurus; onGoItems?: () => void }) {
  const f = useT().firstRun;
  return (
    <Card className="mb-4 max-w-3xl" data-testid="almanac-empty">
      <p className="text-soluk m-0 text-[14.5px] leading-relaxed">
        {balance !== 0 && (
          <span className="text-foreground font-semibold">{f.almanacHave(money(balance))}</span>
        )}
        {onGoItems ? (
          <button
            type="button"
            onClick={onGoItems}
            className="text-pirinc cursor-pointer text-left font-semibold hover:underline focus-visible:outline-2"
            data-testid="almanac-empty-recurring"
          >
            {f.almanacLink}
          </button>
        ) : (
          <span className="text-foreground font-semibold">{f.almanacLink}</span>
        )}
        {f.almanacAfter}
      </p>
    </Card>
  );
}
