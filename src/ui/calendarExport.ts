/**
 * Takvime aktar (.ics): tahmindeki planlı ödeme ve gelirleri takvim etkinliğine çevirir.
 * Serbest harcama payı ve gecikmiş kalemler girmez (tarihi belli değil ya da geçmiş). Biçim
 * `io/ics.ts` (`buildIcs`); bu dosya yalnız hangi olayın hangi başlıkla gireceğine karar verir.
 */
import type { Forecast } from "@/core";
import type { IcsEvent } from "@/io";
import { amountsHidden, money, setAmountsHidden } from "./model";

/**
 * Tahminin bugünden sonraki olayları; kimlik kalem + nominal tarih, takvim yeniden içe aktarınca
 * aynı etkinliği günceller. Dosyaya hep gerçek tutar yazılır (ekrandaki gizlilik modu dosyaya geçmez).
 */
export function calendarEvents(forecast: Forecast): IcsEvent[] {
  const hidden = amountsHidden();
  setAmountsHidden(false);
  try {
    return collect(forecast);
  } finally {
    setAmountsHidden(hidden);
  }
}

function collect(forecast: Forecast): IcsEvent[] {
  const out: IcsEvent[] = [];
  for (const day of forecast.days) {
    for (const e of day.events) {
      if (e.overdue) continue;
      const amount = money(Math.abs(e.amount));
      out.push({
        id: `${e.itemId}-${e.nominal}`.replace(/[^A-Za-z0-9_.:-]/g, "_"),
        date: e.date,
        summary: `${e.name} · ${e.amount > 0 ? "+" : ""}${amount}`,
        description: e.card ? e.card.lines.map((l) => l.name).join(", ") : undefined,
      });
    }
  }
  return out;
}
