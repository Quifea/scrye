/**
 * Sayfa başlığı: Defter, Takvim, Düzenli ve Ayarlar aynı boyda (30px kalın), aynı taban çizgisinde açılır.
 * Kapsayıcı `PAGE_PAD` ile aynı iç boşluğu alır; başlık sol kenara, düğmeler sağa yaslanır.
 *
 * Ayrı dosyada durur: açılış ekranındaki Defter de kullanabilsin diye, liste sayfalarının
 * (Views) parçasını ilk yüklemeye çekmeden. `Views.tsx` aynı bileşeni yeniden dışa verir.
 */
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Sayfa kapsayıcısının iç boşluğu; her sayfada aynı. */
export const PAGE_PAD = "px-8 pt-7 pb-12";

export function PageHead({
  title,
  children,
  lead,
  titleTestId,
  className,
}: {
  title: ReactNode;
  /** Sağa yaslanan düğmeler. */
  children?: ReactNode;
  /** Başlığın hemen yanında duran öğe (Takvim'de ay okları). */
  lead?: ReactNode;
  titleTestId?: string;
  /** Alt boşluğu değiştirmek için (varsayılan `mb-6`). */
  className?: string;
}) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-baseline gap-x-4 gap-y-3", className)}>
      <h1
        className="text-[30px] leading-tight font-bold tracking-[-0.02em]"
        data-testid={titleTestId}
      >
        {title}
      </h1>
      {lead}
      {children && (
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">{children}</div>
      )}
    </div>
  );
}

const STEP_BTN =
  "text-soluk hover:text-foreground hover:bg-yuzey-2 grid size-8 cursor-pointer place-items-center rounded-full transition-colors focus-visible:outline-2";

/**
 * Dönem gezgini (Faz 11): tek hap içinde ‹ Bugüne dön ›. Defter ve Takvim başlığının sağında
 * durur; bugünkü dönemdeyken ortadaki düğme soluk ve pasif.
 */
export function MonthStepper({
  onPrev,
  onNext,
  onHome,
  atHome,
  homeLabel,
  prevLabel,
  nextLabel,
  label,
  testId,
}: {
  onPrev: () => void;
  onNext: () => void;
  onHome: () => void;
  atHome: boolean;
  homeLabel: string;
  prevLabel: string;
  nextLabel: string;
  label: string;
  testId?: string;
}) {
  return (
    <div
      className="bg-card flex h-9 items-center rounded-full border p-0.5"
      role="group"
      aria-label={label}
    >
      <button type="button" className={STEP_BTN} onClick={onPrev} aria-label={prevLabel}>
        <ChevronLeft className="size-4" />
      </button>
      <button
        type="button"
        disabled={atHome}
        onClick={onHome}
        className="text-pirinc disabled:text-soluk-2 enabled:hover:bg-yuzey-2 h-8 cursor-pointer rounded-full px-3 text-[13px] font-semibold transition-colors disabled:cursor-default"
        data-testid={testId}
      >
        {homeLabel}
      </button>
      <button type="button" className={STEP_BTN} onClick={onNext} aria-label={nextLabel}>
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}
