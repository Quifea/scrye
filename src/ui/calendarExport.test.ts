import { describe, expect, it } from "vitest";
import type { Forecast } from "@/core";
import { buildIcs } from "@/io";
import { calendarEvents } from "./calendarExport";
import { amountsHidden, setAmountsHidden } from "./model";

const forecast = {
  today: "2026-12-18",
  overdue: [],
  firstNegativeDay: null,
  lowest: { date: "2026-12-18", balance: 0 },
  months: [],
  days: [
    {
      date: "2026-12-18",
      opening: 0,
      income: 0,
      expense: -100,
      variable: 0,
      closing: -100,
      events: [
        {
          itemId: "eski",
          name: "Gecikmiş",
          kind: "expense",
          amount: -100,
          nominal: "2026-12-01",
          date: "2026-12-18",
          overdue: true,
        },
      ],
    },
    {
      date: "2027-01-05",
      opening: 0,
      income: 3_000_000,
      expense: -1_500_000,
      variable: 0,
      closing: 0,
      events: [
        {
          itemId: "kira",
          name: "Kira",
          kind: "expense",
          amount: -1_500_000,
          nominal: "2027-01-05",
          date: "2027-01-05",
          overdue: false,
        },
        {
          itemId: "maaş",
          name: "Maaş",
          kind: "income",
          amount: 3_000_000,
          nominal: "2027-01-03",
          date: "2027-01-05",
          overdue: false,
        },
      ],
    },
  ],
} as unknown as Forecast;

describe("calendarEvents", () => {
  it("skips overdue items, prefixes income with a plus sign, and generates safe IDs", () => {
    const ev = calendarEvents(forecast);
    expect(ev.map((e) => e.id)).toEqual(["kira-2027-01-05", "maa_-2027-01-03"]);
    expect(ev[0]!.summary).toBe("Kira · 15.000,00 ₺");
    expect(ev[1]!.summary).toBe("Maaş · +30.000,00 ₺");
  });

  it("exports actual amounts and restores the amount visibility setting", () => {
    setAmountsHidden(true);
    const ev = calendarEvents(forecast);
    expect(amountsHidden()).toBe(true);
    setAmountsHidden(false);
    expect(ev[0]!.summary).toContain("15.000,00");
  });

  it("uses the data folder currency in event titles", () => {
    expect(calendarEvents(forecast, "EUR")[0]!.summary).toBe("Kira · €15.000,00");
  });

  it("builds a valid calendar with buildIcs", () => {
    const ics = buildIcs(calendarEvents(forecast), {
      calendarName: "Scrye",
      stamp: new Date(0),
      alarmDaysBefore: 1,
    });
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("DTSTART;VALUE=DATE:20270105");
  });
});
