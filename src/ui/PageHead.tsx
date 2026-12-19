/**
 * Shared page heading with consistent spacing and right-aligned actions. Keeping it separate lets
 * the initial ledger load without importing the list views.
 */
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Shared page padding. */
export const PAGE_PAD = "px-8 pt-7 pb-12";

export function PageHead({
  title,
  children,
  lead,
  titleTestId,
  className,
}: {
  title: ReactNode;
  /** Right-aligned actions. */
  children?: ReactNode;
  /** Element beside the title, such as the calendar month arrows. */
  lead?: ReactNode;
  titleTestId?: string;
  /** Overrides the bottom margin, which defaults to `mb-6`. */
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
 * Shared period navigator. The center button is muted and disabled in the current period.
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
