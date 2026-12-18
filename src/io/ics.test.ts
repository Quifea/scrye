import { describe, expect, it } from "vitest";
import { buildIcs, type IcsEvent, type IcsOptions } from "./ics";

const STAMP = new Date("2026-12-18T13:15:30Z");

function baseOpts(overrides: Partial<IcsOptions> = {}): IcsOptions {
  return {
    calendarName: "Scrye Ödemeler",
    stamp: STAMP,
    ...overrides,
  };
}

describe("buildIcs", () => {
  it("produces exact output for one simple event", () => {
    const event: IcsEvent = {
      id: "kira-2027-01-05",
      date: "2027-01-05",
      summary: "Kira · 15.000 ₺",
    };

    const expected = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Scrye//Scrye//TR",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-CALNAME:Scrye Ödemeler",
      "BEGIN:VEVENT",
      "UID:kira-2027-01-05@scrye",
      "DTSTAMP:20261218T131530Z",
      "DTSTART;VALUE=DATE:20270105",
      "DTEND;VALUE=DATE:20270106",
      "SUMMARY:Kira · 15.000 ₺",
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n");

    expect(buildIcs([event], baseOpts())).toBe(expected);
  });

  it("uses CRLF for every line including the last line", () => {
    const ics = buildIcs(
      [
        {
          id: "ev-1",
          date: "2027-03-10",
          summary: "Elektrik",
          description: "Satır 1\nSatır 2",
        },
      ],
      baseOpts({ alarmDaysBefore: 1 }),
    );

    expect(ics.endsWith("\r\n")).toBe(true);
    const stripped = ics.replace(/\r\n/g, "");
    expect(stripped).not.toContain("\n");
    expect(stripped).not.toContain("\r");
  });

  it("escapes backslash, semicolon, comma, and newlines (backslash first)", () => {
    const ics = buildIcs(
      [
        {
          id: "a\\b;c,d",
          date: "2027-05-01",
          summary: "Kira \\ 15.000,00 ₺; not\nalt satır",
          description: "Satır1\r\nSatır2\rSatır3\n\\n;,",
        },
      ],
      baseOpts({ calendarName: "Bütçe, 2027; Ev\\Kişisel" }),
    );

    const unfolded = ics.replace(/\r\n /g, "");
    const lines = unfolded.split("\r\n");

    expect(lines).toContain("X-WR-CALNAME:Bütçe\\, 2027\\; Ev\\\\Kişisel");
    expect(lines).toContain("UID:a\\\\b\\;c\\,d@scrye");
    expect(lines).toContain("SUMMARY:Kira \\\\ 15.000\\,00 ₺\\; not\\nalt satır");
    expect(lines).toContain("DESCRIPTION:Satır1\\nSatır2\\nSatır3\\n\\\\n\\;\\,");
  });

  it("folds long Turkish summary with ş ğ ı and emoji at <= 75 UTF-8 octets without splitting characters", () => {
    const summary =
      "Şubat ayı doğalgaz, elektrik, su ve apartman aidatı ödemesi — ğüşiöç 💸 toplam tutar 15.000,00 ₺ hatırlatması 🏠";
    const ics = buildIcs(
      [
        {
          id: "turkish-long",
          date: "2027-02-15",
          summary,
        },
      ],
      baseOpts(),
    );

    const encoder = new TextEncoder();
    const physicalLines = ics.slice(0, -2).split("\r\n");

    expect(ics).toContain("\r\n ");
    for (const line of physicalLines) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
      // No lone UTF-16 surrogates from a split emoji
      expect(line).not.toMatch(
        /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/,
      );
    }

    const unfoldedLines = ics.replace(/\r\n /g, "").split("\r\n");
    const expectedSummaryLine =
      "SUMMARY:Şubat ayı doğalgaz\\, elektrik\\, su ve apartman aidatı ödemesi — ğüşiöç 💸 toplam tutar 15.000\\,00 ₺ hatırlatması 🏠";
    expect(unfoldedLines).toContain(expectedSummaryLine);
  });

  it("never splits a multi-byte character or surrogate pair at the exact 75-octet boundary", () => {
    // "SUMMARY:" is 8 bytes; 66 ASCII bytes makes 74 bytes before "ş" (2 bytes) and 65 ASCII bytes makes 73 before "💸" (4 bytes).
    const twoByteBoundary = "a".repeat(66) + "ş" + "b".repeat(72) + "ğ" + "c".repeat(10);
    const fourByteBoundary = "a".repeat(65) + "💸" + "b".repeat(71) + "🏠" + "c".repeat(10);

    const ics = buildIcs(
      [
        { id: "b2", date: "2027-04-01", summary: twoByteBoundary },
        { id: "b4", date: "2027-04-02", summary: fourByteBoundary },
      ],
      baseOpts(),
    );

    const encoder = new TextEncoder();
    const physicalLines = ics.slice(0, -2).split("\r\n");
    for (const line of physicalLines) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
      expect(line).not.toMatch(
        /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/,
      );
    }

    const unfoldedLines = ics.replace(/\r\n /g, "").split("\r\n");
    expect(unfoldedLines).toContain(`SUMMARY:${twoByteBoundary}`);
    expect(unfoldedLines).toContain(`SUMMARY:${fourByteBoundary}`);
  });

  it("computes DTEND across year end and leap year correctly in UTC", () => {
    const ics = buildIcs(
      [
        { id: "year-end", date: "2026-12-31", summary: "Yıl sonu" },
        { id: "leap-day", date: "2028-02-28", summary: "Artık yıl" },
        { id: "leap-next", date: "2028-02-29", summary: "Artık gün" },
        { id: "non-leap", date: "2026-02-28", summary: "Şubat sonu" },
      ],
      baseOpts(),
    );

    const lines = ics.split("\r\n");
    const pairs = lines.filter((l) => l.startsWith("DTSTART;") || l.startsWith("DTEND;"));

    expect(pairs).toEqual([
      "DTSTART;VALUE=DATE:20261231",
      "DTEND;VALUE=DATE:20270101",
      "DTSTART;VALUE=DATE:20280228",
      "DTEND;VALUE=DATE:20280229",
      "DTSTART;VALUE=DATE:20280229",
      "DTEND;VALUE=DATE:20280301",
      "DTSTART;VALUE=DATE:20260228",
      "DTEND;VALUE=DATE:20260301",
    ]);
  });

  it("emits VALARM with correct TRIGGER for 0, 1, and 3 days before", () => {
    const event: IcsEvent = {
      id: "internet",
      date: "2027-06-15",
      summary: "İnternet; 500,00 ₺",
    };

    const cases: Array<[number, string]> = [
      [0, "TRIGGER:PT9H"],
      [1, "TRIGGER:-PT15H"],
      [3, "TRIGGER:-PT63H"],
    ];

    for (const [days, expectedTrigger] of cases) {
      const ics = buildIcs([event], baseOpts({ alarmDaysBefore: days }));
      const lines = ics.split("\r\n");
      const alarmStart = lines.indexOf("BEGIN:VALARM");
      expect(alarmStart).toBeGreaterThan(-1);
      expect(lines.slice(alarmStart, alarmStart + 5)).toEqual([
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        "DESCRIPTION:İnternet\\; 500\\,00 ₺",
        expectedTrigger,
        "END:VALARM",
      ]);
    }
  });

  it("throws RangeError for invalid alarmDaysBefore values", () => {
    const events: IcsEvent[] = [{ id: "e1", date: "2027-01-10", summary: "Test" }];

    expect(() => buildIcs(events, baseOpts({ alarmDaysBefore: 31 }))).toThrow(RangeError);
    expect(() => buildIcs(events, baseOpts({ alarmDaysBefore: 1.5 }))).toThrow(RangeError);
    expect(() => buildIcs(events, baseOpts({ alarmDaysBefore: -1 }))).toThrow(RangeError);
    expect(() => buildIcs(events, baseOpts({ alarmDaysBefore: Number.NaN }))).toThrow(RangeError);
  });

  it("throws RangeError containing event id for invalid dates", () => {
    expect(() =>
      buildIcs([{ id: "bad-feb-30", date: "2026-02-30", summary: "Geçersiz" }], baseOpts()),
    ).toThrow(RangeError);
    expect(() =>
      buildIcs([{ id: "bad-feb-30", date: "2026-02-30", summary: "Geçersiz" }], baseOpts()),
    ).toThrow(/bad-feb-30/);

    expect(() =>
      buildIcs([{ id: "non-leap-29", date: "2026-02-29", summary: "Geçersiz" }], baseOpts()),
    ).toThrow(/non-leap-29/);

    expect(() =>
      buildIcs([{ id: "bad-format", date: "2026/02/10", summary: "Geçersiz" }], baseOpts()),
    ).toThrow(/bad-format/);
  });

  it("produces a valid empty calendar when events list is empty", () => {
    const expected = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Scrye//Scrye//TR",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-CALNAME:Scrye Ödemeler",
      "END:VCALENDAR",
      "",
    ].join("\r\n");

    const ics = buildIcs([], baseOpts());
    expect(ics).toBe(expected);
    expect(ics).not.toContain("BEGIN:VEVENT");
  });
});
