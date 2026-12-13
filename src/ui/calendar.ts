/**
 * Takvim açılır penceresinin (DatePicker) saf hesapları: pazartesiyle başlayan ay ızgarası,
 * klavyeyle gün gezinme ve sınıra kırpma. Tarih metindir ("YYYY-MM-DD"); hesaplar `core/date`
 * üzerinden, JavaScript Date'siz yapılır. React bilmez; testleri calendar.test.ts.
 */
import {
  addDays,
  addMonths,
  formatIsoDate,
  isValidIsoDate,
  maxDate,
  minDate,
  weekday,
  type IsoDate,
} from "@/core";

/** Izgara hep 6 hafta: ay değişince pencerenin yüksekliği oynamasın. */
export const GRID_WEEKS = 6;

/**
 * Ayın takvim ızgarası: 6 satır × 7 gün, her satır pazartesiyle başlar. Ayın ilk gününden önceki
 * ve son gününden sonraki hücreler komşu aylardan doldurulur.
 */
export function monthGrid(year: number, month: number): IsoDate[][] {
  const first = formatIsoDate({ year, month, day: 1 });
  const start = addDays(first, 1 - weekday(first));
  return Array.from({ length: GRID_WEEKS }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)),
  );
}

/** Tarihi [min, max] aralığına kırpar; sınır verilmezse o yön açıktır. */
export function clampDate(date: IsoDate, min?: IsoDate, max?: IsoDate): IsoDate {
  let d = date;
  if (min) d = maxDate(d, min);
  if (max) d = minDate(d, max);
  return d;
}

export function inRange(date: IsoDate, min?: IsoDate, max?: IsoDate): boolean {
  return (!min || date >= min) && (!max || date <= max);
}

/** "YYYY-MM" */
export function yearMonthOf(date: IsoDate): string {
  return date.slice(0, 7);
}

/** Pencere açılırken odaklanacak gün: geçerli değer, değilse bugün; ikisi de sınıra kırpılır. */
export function initialFocus(
  value: IsoDate | undefined,
  today: IsoDate,
  min?: IsoDate,
  max?: IsoDate,
): IsoDate {
  return clampDate(value && isValidIsoDate(value) ? value : today, min, max);
}

/**
 * Izgarada klavye gezintisi (WAI-ARIA tarih seçici deseni): oklar ±1 gün / ±1 hafta, Home/End
 * haftanın başı/sonu, PageUp/PageDown ±1 ay, Shift ile ±1 yıl. Sonuç sınıra kırpılır. Tuş
 * gezinme tuşu değilse `null`.
 */
export function moveFocus(
  date: IsoDate,
  key: string,
  shift: boolean,
  min?: IsoDate,
  max?: IsoDate,
): IsoDate | null {
  const next = (() => {
    switch (key) {
      case "ArrowLeft":
        return addDays(date, -1);
      case "ArrowRight":
        return addDays(date, 1);
      case "ArrowUp":
        return addDays(date, -7);
      case "ArrowDown":
        return addDays(date, 7);
      case "Home":
        return addDays(date, 1 - weekday(date));
      case "End":
        return addDays(date, 7 - weekday(date));
      case "PageUp":
        return addMonths(date, shift ? -12 : -1);
      case "PageDown":
        return addMonths(date, shift ? 12 : 1);
      default:
        return null;
    }
  })();
  return next === null ? null : clampDate(next, min, max);
}

/**
 * Ay oklarıyla (‹ ›) geçiş: odaktaki gün komşu aya taşınır (ayda o gün yoksa ayın son günü) ve
 * sınıra kırpılır.
 */
export function shiftFocusMonth(
  date: IsoDate,
  months: number,
  min?: IsoDate,
  max?: IsoDate,
): IsoDate {
  return clampDate(addMonths(date, months), min, max);
}

/** Ay okunun açık olup olmadığı: o yönde seçilebilir en az bir gün var mı. */
export function canShiftMonth(
  date: IsoDate,
  months: -1 | 1,
  min?: IsoDate,
  max?: IsoDate,
): boolean {
  const ym = yearMonthOf(date);
  return months < 0 ? !min || yearMonthOf(min) < ym : !max || yearMonthOf(max) > ym;
}
