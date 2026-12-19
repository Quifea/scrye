/**
 * Base UI date picker with a Monday-first grid and localized labels. Arrow keys move by day or
 * week, Home and End by week boundary, and Page Up and Page Down by month or, with Shift, year.
 * Enter and Space select, and Escape closes. See `calendar.ts` for date calculations.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Popover } from "@base-ui/react/popover";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { isValidIsoDate, parseIsoDate, today as todayOf, type IsoDate, type Weekday } from "@/core";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useLang, useT } from "@/i18n/react";
import {
  canShiftMonth,
  initialFocus,
  inRange,
  monthGrid,
  moveFocus,
  shiftFocusMonth,
  yearMonthOf,
} from "./calendar";
import { dayMonthYear, fullDate, monthTitle, weekdayName } from "./model";

const WEEKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7];

export interface DatePickerProps {
  value: IsoDate;
  onChange: (date: IsoDate) => void;
  /** Accessible field name, announced alongside the selected date. */
  label: string;
  /** Inclusive bounds for selectable dates. */
  min?: IsoDate;
  max?: IsoDate;
  /** The application's date, defaulting to the local date. */
  today?: IsoDate;
  id?: string;
  disabled?: boolean;
  className?: string;
  "data-testid"?: string;
}

export function DatePicker({
  value,
  onChange,
  label,
  min,
  max,
  today,
  id,
  disabled,
  className,
  "data-testid": testId,
}: DatePickerProps) {
  const t = useT();
  const lang = useLang();
  const now = today ?? todayOf();
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState<IsoDate>(() => initialFocus(value, now, min, max));
  const gridRef = useRef<HTMLTableElement>(null);
  const focusDayRef = useRef<HTMLButtonElement>(null);
  /** Move focus to the new day after keyboard navigation, even across months. */
  const keyMoved = useRef(false);

  useEffect(() => {
    if (!keyMoved.current) return;
    keyMoved.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${focused}"]`)?.focus();
  }, [focused]);

  const onOpenChange = (next: boolean) => {
    if (next) setFocused(initialFocus(value, now, min, max));
    setOpen(next);
  };

  const pick = (date: IsoDate) => {
    if (!inRange(date, min, max)) return;
    onChange(date);
    setOpen(false);
  };

  const onGridKey = (e: KeyboardEvent<HTMLTableElement>) => {
    const next = moveFocus(focused, e.key, e.shiftKey, min, max);
    if (next === null) return; // The button handles Enter and Space. The popover handles Escape.
    e.preventDefault();
    keyMoved.current = true;
    setFocused(next);
  };

  const { year, month } = parseIsoDate(focused);
  const viewMonth = yearMonthOf(focused);
  const valid = isValidIsoDate(value);
  const shown = valid ? dayMonthYear(value, lang) : t.giris.datePicker.dialog;

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger
        id={id}
        disabled={disabled}
        aria-label={t.giris.datePicker.trigger(label, shown)}
        data-testid={testId}
        className={cn(
          "border-input flex h-8 items-center gap-2 rounded-lg border bg-transparent px-2.5 text-left text-sm whitespace-nowrap transition-colors outline-none",
          "hover:bg-muted focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-3",
          "disabled:pointer-events-none disabled:opacity-50 data-popup-open:bg-muted",
          className,
        )}
      >
        <CalendarDays aria-hidden className="text-muted-foreground size-4 shrink-0" />
        <span className={cn(!valid && "text-muted-foreground")}>{shown}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="isolate z-50">
          <Popover.Popup
            initialFocus={focusDayRef}
            aria-label={t.giris.datePicker.dialog}
            className={cn(
              "bg-popover text-popover-foreground ring-foreground/10 origin-(--transform-origin) rounded-lg p-3 shadow-md ring-1 outline-none",
              "data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 duration-100",
            )}
            data-testid={testId ? `${testId}-popup` : undefined}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t.common.prevMonth}
                disabled={!canShiftMonth(focused, -1, min, max)}
                onClick={() => setFocused(shiftFocusMonth(focused, -1, min, max))}
              >
                <ChevronLeft aria-hidden />
              </Button>
              <Popover.Title className="text-sm font-medium" aria-live="polite">
                {monthTitle(viewMonth, lang)}
              </Popover.Title>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t.common.nextMonth}
                disabled={!canShiftMonth(focused, 1, min, max)}
                onClick={() => setFocused(shiftFocusMonth(focused, 1, min, max))}
              >
                <ChevronRight aria-hidden />
              </Button>
            </div>
            <table
              ref={gridRef}
              role="grid"
              aria-label={monthTitle(viewMonth, lang)}
              className="border-collapse"
              onKeyDown={onGridKey}
            >
              <thead>
                <tr>
                  {WEEKDAYS.map((w) => (
                    <th
                      key={w}
                      scope="col"
                      abbr={weekdayName(w, "long", lang)}
                      className="text-muted-foreground size-9 p-0 text-center text-xs font-normal"
                    >
                      {weekdayName(w, "short", lang)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {monthGrid(year, month).map((week) => (
                  <tr key={week[0]}>
                    {week.map((d) => {
                      const selected = valid && d === value;
                      const isToday = d === now;
                      const outside = yearMonthOf(d) !== viewMonth;
                      const enabled = inRange(d, min, max);
                      const isFocus = d === focused;
                      return (
                        <td key={d} role="gridcell" aria-selected={selected} className="p-0">
                          <button
                            type="button"
                            ref={isFocus ? focusDayRef : undefined}
                            data-date={d}
                            tabIndex={isFocus ? 0 : -1}
                            disabled={!enabled}
                            aria-label={fullDate(d, lang)}
                            aria-current={isToday ? "date" : undefined}
                            onClick={() => pick(d)}
                            onFocus={() => d !== focused && setFocused(d)}
                            className={cn(
                              "relative size-9 cursor-pointer rounded-md text-sm tabular-nums outline-none",
                              "hover:bg-muted focus-visible:ring-ring/50 focus-visible:ring-3",
                              "disabled:pointer-events-none disabled:opacity-30",
                              outside && "text-muted-foreground",
                              isToday && !selected && "ring-pirinc font-semibold ring-1 ring-inset",
                              selected && "bg-pirinc text-background hover:bg-pirinc font-medium",
                            )}
                          >
                            {Number(d.slice(8, 10))}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
