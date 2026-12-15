/**
 * "Add to calendar", without a server: an .ics file built in the browser and
 * a Google Calendar link. Both describe one event, in UTC, so a phone in
 * another time zone still lands on the right hour.
 */

export type CalendarEvent = {
  uid: string;
  title: string;
  start: number;
  minutes: number;
  where?: string;
  details?: string;
  url?: string;
};

const pad = (value: number) => String(value).padStart(2, "0");

/** 20261215T190000Z */
export const icsStamp = (ms: number) => {
  const d = new Date(ms);
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
};

/** RFC 5545 text: backslash, semicolon, comma and newlines escaped. */
const escapeText = (text: string) =>
  text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Lines longer than 75 octets fold onto continuation lines starting with a space. */
const fold = (line: string) => {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = ` ${rest.slice(74)}`;
  }
  out.push(rest);
  return out.join("\r\n");
};

export function icsFor(event: CalendarEvent): string {
  const end = event.start + event.minutes * 60_000;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Quests and Fables//Next session//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${event.uid}`,
    `DTSTAMP:${icsStamp(Date.now())}`,
    `DTSTART:${icsStamp(event.start)}`,
    `DTEND:${icsStamp(end)}`,
    `SUMMARY:${escapeText(event.title)}`,
    event.where ? `LOCATION:${escapeText(event.where)}` : "",
    event.details ? `DESCRIPTION:${escapeText(event.details)}` : "",
    event.url ? `URL:${event.url}` : "",
    "BEGIN:VALARM",
    "TRIGGER:-PT2H",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeText(event.title)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Hands the browser an .ics file to open or save. */
export function downloadIcs(event: CalendarEvent, filename = "next-session.ics") {
  const blob = new Blob([icsFor(event)], { type: "text/calendar;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export function googleCalendarLink(event: CalendarEvent): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${icsStamp(event.start)}/${icsStamp(event.start + event.minutes * 60_000)}`,
  });
  if (event.where) params.set("location", event.where);
  const details = [event.details, event.url].filter(Boolean).join("\n\n");
  if (details) params.set("details", details);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
