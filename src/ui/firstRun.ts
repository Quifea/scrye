/**
 * İlk açılış ve boş durumlar: bir sayfanın gerçek içerik yerine yönlendirme göstermesi gerekip
 * gerekmediğine karar veren fonksiyonlar. Metinler sözlükte (`firstRun`), çizim
 * `EmptyStates.tsx`'te.
 */
import { onboardingCurrency } from "./currency";
import type { Forecast, IsoDate, Kurus } from "@/core";
import { t, type Lang } from "@/i18n";
import type { ScryeData, ScryeStore } from "@/storage";

/** İlk kurulumun adımları; klasör seçimi masaüstünde (ya da `?bos` önizlemesinde) görünür. */
export const SETUP_STEPS = ["folder", "nick", "balance"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

/** Yalnız yeni klasörde dosya dili ve ilk hesap arayüz dilini izler. */
export async function initializeFolder(
  store: ScryeStore,
  lang: Lang,
  nick: string,
  opening: Kurus,
  today: IsoDate,
  currency = onboardingCurrency(lang),
): Promise<void> {
  await store.initialize({ lang, currency, nick: nick.trim() || undefined });
  await store.saveAccounts([
    {
      id: lang === "en" ? "main-account" : "ana-hesap",
      name: t(lang).onboarding.mainAccount,
      type: "bank",
      openingBalance: opening,
      openingDate: today,
    },
  ]);
}

/** Defter hiç boş mu: ne yazılmış bir işlem ne de tekrarlanan bir kalem var. */
export function ledgerIsEmpty(data: Pick<ScryeData, "transactions" | "items">): boolean {
  return data.transactions.length === 0 && data.items.length === 0;
}

/**
 * Takvimin tahmini anlamsız mı: önümüzdeki günlerde hiçbir olay, gecikmiş kalem ya da değişken
 * harcama payı yok. Bu durumda bakiye çizgisi düz, kartlar sıfırdır; yerine yönlendirme gösterilir.
 */
export function forecastIsEmpty(forecast: Pick<Forecast, "days" | "overdue">): boolean {
  return (
    forecast.overdue.length === 0 &&
    forecast.days.every((d) => d.events.length === 0 && d.variable === 0)
  );
}

/** Düzenli sayfasında ne kalem ne de kartla taksitli alım varsa üstteki özet yerine yönlendirme. */
export function recurringIsEmpty(itemCount: number, purchaseCount: number): boolean {
  return itemCount === 0 && purchaseCount === 0;
}

/** Bu ay gelir satırı boşken "maaşını ekle" önerisi: hiç düzenli gelir kalemi yoksa. */
export function suggestIncome(data: Pick<ScryeData, "items">): boolean {
  return !data.items.some((i) => i.kind === "income");
}
