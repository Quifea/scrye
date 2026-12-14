/**
 * Kenar çubuğundaki "ayna": bugünden sonraki günlerin kapanış bakiyesi, en düşük gün ve eksiye
 * ilk düşülen gün. Uygulamanın adı buradan (scrying: aynaya bakıp geleceği görmek); her
 * sayfada küçük bir şerit olarak durur. React bilmez; testleri mirror.test.ts.
 */
import type { Forecast } from "@/core";
import type { IsoDate, Kurus } from "@/core";

export interface Mirror {
  /** Bugün dahil, en çok `days` günün kapanış bakiyeleri. */
  points: Kurus[];
  /** Penceredeki en düşük kapanış ve günü (ilk görülen). */
  low: { date: IsoDate; balance: Kurus; index: number };
  /** Penceredeki ilk eksi gün; yoksa null. */
  firstNegative: { date: IsoDate; index: number } | null;
  /** Pencerenin son günü. */
  end: IsoDate;
}

/** Tahminden aynayı çıkarır; tahminde gün yoksa null. */
export function mirrorOf(forecast: Forecast, days = 30): Mirror | null {
  const window = forecast.days.slice(0, Math.max(1, days));
  if (window.length === 0) return null;
  const points = window.map((d) => d.closing);
  let lowIndex = 0;
  points.forEach((p, i) => {
    if (p < points[lowIndex]!) lowIndex = i;
  });
  const negIndex = points.findIndex((p) => p < 0);
  return {
    points,
    low: { date: window[lowIndex]!.date, balance: points[lowIndex]!, index: lowIndex },
    firstNegative: negIndex < 0 ? null : { date: window[negIndex]!.date, index: negIndex },
    end: window[window.length - 1]!.date,
  };
}

/**
 * Şeridin SVG yolu: `width × height` kutuya sığdırılmış basamaklı çizgi (bakiye gün içinde
 * değil gün sonunda değişir). Sıfır çizgisinin y'si de döner; sıfır kutunun dışındaysa null.
 */
export function mirrorPath(
  points: readonly Kurus[],
  width: number,
  height: number,
  pad = 2,
): { line: string; zeroY: number | null; x: (i: number) => number; y: (v: Kurus) => number } {
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const step = points.length > 1 ? width / (points.length - 1) : 0;
  const x = (i: number) => Math.round(i * step * 100) / 100;
  const y = (v: Kurus) =>
    max === min
      ? Math.round(height / 2)
      : Math.round((pad + ((max - v) / span) * (height - 2 * pad)) * 100) / 100;
  let line = "";
  points.forEach((p, i) => {
    if (i === 0) line = `M${x(0)} ${y(p)}`;
    else line += ` H${x(i)} V${y(p)}`;
  });
  const zeroY = min <= 0 && max >= 0 && max !== min ? y(0) : null;
  return { line, zeroY, x, y };
}
