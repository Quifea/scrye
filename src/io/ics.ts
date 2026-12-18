/**
 * Yaklaşan ödemeleri RFC 5545 uyumlu iCalendar (.ics) belgesine dönüştürür.
 * Tüm tarih ve zaman damgası hesapları UTC üzerinden yapılır; çıktı deterministiktir.
 */
import type { IsoDate } from "../core";

export interface IcsEvent {
  /** Stable unique id, e.g. "kira-2027-01-05". Used to build UID. */
  id: string;
  /** All-day event date. */
  date: IsoDate;
  /** Title, e.g. "Kira · 15.000,00 ₺". May contain any Unicode, commas, semicolons, backslashes, newlines. */
  summary: string;
  /** Optional longer text. Same escaping rules. */
  description?: string;
}

export interface IcsOptions {
  /** Calendar name -> X-WR-CALNAME. */
  calendarName: string;
  /** Fixed timestamp for DTSTAMP, as a UTC Date (passed in so output is deterministic). */
  stamp: Date;
  /** If set (0-30), each event gets a VALARM DISPLAY reminder this many days before at 09:00 local; 0 = same day 09:00. */
  alarmDaysBefore?: number;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_LINE_OCTETS = 75;
const CRLF = "\r\n";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function pad4(n: number): string {
  return String(n).padStart(4, "0");
}

function formatUtcDateCompact(date: Date): string {
  return `${pad4(date.getUTCFullYear())}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}`;
}

function formatUtcTimestamp(stamp: Date): string {
  if (!(stamp instanceof Date) || Number.isNaN(stamp.getTime())) {
    throw new RangeError("Invalid DTSTAMP date");
  }
  return (
    `${formatUtcDateCompact(stamp)}T` +
    `${pad2(stamp.getUTCHours())}${pad2(stamp.getUTCMinutes())}${pad2(stamp.getUTCSeconds())}Z`
  );
}

function parseDateRange(date: IsoDate, eventId: string): { start: string; end: string } {
  const match = ISO_DATE_RE.exec(date);
  if (!match) {
    throw new RangeError(`Invalid date "${date}" for event "${eventId}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const startUtc = new Date(0);
  startUtc.setUTCFullYear(year, month - 1, day);
  startUtc.setUTCHours(0, 0, 0, 0);

  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    startUtc.getUTCFullYear() !== year ||
    startUtc.getUTCMonth() !== month - 1 ||
    startUtc.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid date "${date}" for event "${eventId}"`);
  }

  const endUtc = new Date(0);
  endUtc.setUTCFullYear(year, month - 1, day + 1);
  endUtc.setUTCHours(0, 0, 0, 0);

  return {
    start: formatUtcDateCompact(startUtc),
    end: formatUtcDateCompact(endUtc),
  };
}

function formatAlarmTrigger(alarmDaysBefore: number | undefined): string | undefined {
  if (alarmDaysBefore === undefined) return undefined;
  if (!Number.isInteger(alarmDaysBefore) || alarmDaysBefore < 0 || alarmDaysBefore > 30) {
    throw new RangeError(
      `alarmDaysBefore must be an integer between 0 and 30, got ${String(alarmDaysBefore)}`,
    );
  }
  if (alarmDaysBefore === 0) return "PT9H";
  return `-PT${alarmDaysBefore * 24 - 9}H`;
}

function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function utf8CharBytes(char: string): number {
  const cp = char.codePointAt(0) ?? 0;
  if (cp <= 0x7f) return 1;
  if (cp <= 0x7ff) return 2;
  if (cp <= 0xffff) return 3;
  return 4;
}

function foldLine(line: string): string {
  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;

  for (const char of line) {
    const charBytes = utf8CharBytes(char);
    if (currentBytes + charBytes > MAX_LINE_OCTETS) {
      chunks.push(current);
      current = " " + char;
      currentBytes = 1 + charBytes;
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }
  chunks.push(current);
  return chunks.join(CRLF);
}

/**
 * Verilen ödeme etkinliklerinden RFC 5545 uyumlu iCalendar metni üretir.
 */
export function buildIcs(events: IcsEvent[], opts: IcsOptions): string {
  const dtstamp = formatUtcTimestamp(opts.stamp);
  const alarmTrigger = formatAlarmTrigger(opts.alarmDaysBefore);

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Scrye//Scrye//TR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(opts.calendarName)}`,
  ];

  for (const event of events) {
    const { start, end } = parseDateRange(event.date, event.id);
    const escapedSummary = escapeText(event.summary);

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${escapeText(event.id)}@scrye`);
    lines.push(`DTSTAMP:${dtstamp}`);
    lines.push(`DTSTART;VALUE=DATE:${start}`);
    lines.push(`DTEND;VALUE=DATE:${end}`);
    lines.push(`SUMMARY:${escapedSummary}`);
    if (event.description !== undefined && event.description !== "") {
      lines.push(`DESCRIPTION:${escapeText(event.description)}`);
    }
    lines.push("TRANSP:TRANSPARENT");

    if (alarmTrigger !== undefined) {
      lines.push("BEGIN:VALARM");
      lines.push("ACTION:DISPLAY");
      lines.push(`DESCRIPTION:${escapedSummary}`);
      lines.push(`TRIGGER:${alarmTrigger}`);
      lines.push("END:VALARM");
    }

    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");

  return lines.map(foldLine).join(CRLF) + CRLF;
}
