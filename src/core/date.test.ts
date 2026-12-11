import { describe, expect, it } from "vitest";
import {
  DateError,
  addDays,
  addMonths,
  daysInMonth,
  diffDays,
  endOfMonth,
  formatIsoDate,
  fromDayNumber,
  isLeapYear,
  isValidIsoDate,
  isWeekend,
  monthKey,
  startOfMonth,
  toDayNumber,
  today,
  weekday,
} from "./date";

describe("artık yıl ve ay uzunluğu", () => {
  it.each([
    [2024, true],
    [2025, false],
    [2028, true],
    [1900, false],
    [2000, true],
    [2100, false],
  ])("%d artık mı: %s", (year, expected) => {
    expect(isLeapYear(year)).toBe(expected);
  });

  it("şubat", () => {
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
  });

  it("30 ve 31 çeken aylar", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => daysInMonth(2026, m))).toEqual([
      31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
    ]);
  });
});

describe("doğrulama", () => {
  it.each(["2026-12-11", "2028-02-29", "0001-01-01", "9999-12-31"])("geçerli: %s", (text) => {
    expect(isValidIsoDate(text)).toBe(true);
  });

  it.each([
    "2026-02-29",
    "2026-13-01",
    "2026-00-10",
    "2026-04-31",
    "2026-1-5",
    "26-01-01",
    "2026/01/01",
    "",
    "2026-01-01T00:00",
  ])("geçersiz: %j", (text) => {
    expect(isValidIsoDate(text)).toBe(false);
  });

  it("formatIsoDate olmayan günü reddeder", () => {
    expect(() => formatIsoDate({ year: 2026, month: 2, day: 29 })).toThrow(DateError);
  });
});

describe("gün numarası", () => {
  it("bilinen noktalar", () => {
    expect(toDayNumber("1970-01-01")).toBe(0);
    expect(toDayNumber("1970-01-02")).toBe(1);
    expect(toDayNumber("1969-12-31")).toBe(-1);
    expect(toDayNumber("2000-03-01")).toBe(11017);
  });

  it("gidiş-dönüş, 1900-2100 arasının her günü", () => {
    let day = toDayNumber("1900-01-01");
    const end = toDayNumber("2100-12-31");
    let previous = "";
    for (; day <= end; day++) {
      const iso = fromDayNumber(day);
      expect(iso > previous).toBe(true);
      expect(toDayNumber(iso)).toBe(day);
      previous = iso;
    }
  });
});

describe("gün ve ay ekleme", () => {
  it("ay ve yıl geçişi", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2026-03-29", 1)).toBe("2026-03-30"); // yaz saati tuzağı yok
  });

  it("diffDays", () => {
    expect(diffDays("2026-01-01", "2026-12-31")).toBe(364);
    expect(diffDays("2028-01-01", "2028-12-31")).toBe(365);
    expect(diffDays("2026-12-11", "2026-12-01")).toBe(-10);
  });

  it("addMonths ay sonuna sıkıştırır", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonths("2026-11-15", 2)).toBe("2027-01-15");
    expect(addMonths("2026-01-15", -13)).toBe("2024-12-15");
  });

  it("ay başı, ay sonu, ay anahtarı", () => {
    expect(startOfMonth("2026-12-11")).toBe("2026-12-01");
    expect(endOfMonth("2028-02-10")).toBe("2028-02-29");
    expect(endOfMonth("2026-04-10")).toBe("2026-04-30");
    expect(monthKey("2026-12-11")).toBe("2026-12");
  });
});

describe("hafta günü", () => {
  it.each([
    ["1970-01-01", 4],
    ["2026-12-11", 5], // cuma
    ["2026-12-13", 7], // pazar
    ["2026-12-14", 1], // pazartesi
    ["2026-11-01", 7], // pazar
    ["1969-12-29", 1], // gün numarası negatif
  ])("%s → %d", (date, expected) => {
    expect(weekday(date)).toBe(expected);
  });

  it("hafta sonu", () => {
    expect(isWeekend("2026-12-12")).toBe(true);
    expect(isWeekend("2026-12-13")).toBe(true);
    expect(isWeekend("2026-12-14")).toBe(false);
  });
});

describe("today", () => {
  it("yerel saatin takvim gününü verir", () => {
    expect(today(new Date(2026, 11, 11, 23, 59))).toBe("2026-12-11");
    expect(today(new Date(2026, 0, 1, 0, 0))).toBe("2026-01-01");
  });
});
