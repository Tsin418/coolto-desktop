import { isIanaTimeZone, isNamedTimeZone, resolveInstant, wallTimeOf } from "../tracker/zoned-instant.js";
import { windowsTimeZone } from "./windows-time-zones.js";

export interface CalendarInviteTime {
  /** UTC, or null when the zone is unknown or the entry covers whole days. */
  instant: string | null;
  /** The clock as written: `YYYY-MM-DD HH:mm`, or only the date. */
  wall: string;
  /** An IANA zone to show the time in; otherwise the name as written. */
  zone: string | null;
}
export interface CalendarInvite {
  title: string;
  start: CalendarInviteTime | null;
  end: CalendarInviteTime | null;
  location: string;
  organizer: string;
  canceled: boolean;
}

interface Property { name: string; parameters: Record<string, string>; value: string }

const MAX_CHARS = 400_000;
const MAX_EVENTS = 5;
const LABELS = {
  en: { invite: "Calendar invitation", canceled: "Calendar cancellation", title: "Title", start: "Start",
    end: "End", location: "Location", organizer: "Organizer" },
  zh: { invite: "日历邀请", canceled: "日历邀请已取消", title: "标题", start: "开始",
    end: "结束", location: "地点", organizer: "组织者" },
} as const;
export type MailTextLanguage = keyof typeof LABELS;

/** The meetings of a `text/calendar` part. Replies of attendees and unreadable entries are left out. */
export function parseCalendarInvites(source: string): CalendarInvite[] {
  const lines = source.slice(0, MAX_CHARS).replace(/\r\n?/gu, "\n").replace(/\n[ \t]/gu, "").split("\n");
  const offsets = fixedZoneOffsets(lines);
  const invites: CalendarInvite[] = [];
  let method = "";
  let event: Property[] | null = null;
  let nested = 0;
  for (const line of lines) {
    const item = property(line);
    if (!item) continue;
    if (item.name === "METHOD") method = item.value.toUpperCase();
    else if (item.name === "BEGIN" && item.value === "VEVENT") { event = []; nested = 0; }
    else if (event && item.name === "BEGIN") nested += 1;
    else if (event && item.name === "END" && item.value === "VEVENT") {
      // Each one costs time, and a mail can hold thousands.
      const invite = method === "REPLY" || invites.length >= MAX_EVENTS ? null : toInvite(event, method, offsets);
      if (invite) invites.push(invite);
      event = null;
    } else if (event && item.name === "END") nested -= 1;
    else if (event && nested === 0) event.push(item); // an alarm has a trigger and a text of its own
  }
  return invites;
}

/** The invitations as lines of mail text, so that a quote and a time can be checked against it. */
export function calendarInviteText(
  invites: readonly CalendarInvite[], deviceZone: string, language: MailTextLanguage = "en",
): string {
  const label = LABELS[language];
  const line = (name: string, value: string): string[] => value ? [`${name}: ${value}`] : [];
  return invites.map((invite) => [
    invite.canceled ? label.canceled : label.invite,
    ...line(label.title, invite.title),
    ...line(label.start, timeText(invite.start, deviceZone)),
    ...line(label.end, timeText(invite.end, deviceZone)),
    ...line(label.location, invite.location),
    ...line(label.organizer, invite.organizer),
  ].join("\n")).join("\n\n");
}

const BLOCK = new RegExp(
  `^(?:${Object.values(LABELS).map((value) => value.invite).join("|")})\\n(?:.*\\n)?` +
  `(?:${Object.values(LABELS).map((value) => value.start).join("|")}): ` +
  "(\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}) \\(([^()\\n]+)\\)$", "gmu",
);

/** The start instants of the invitations {@link calendarInviteText} wrote into a mail text. */
export function readCalendarInviteStarts(text: string): string[] {
  return [...text.matchAll(BLOCK)].flatMap((match) => {
    const instant = resolveInstant(match[1]!.replace(" ", "T"), match[2]!);
    return Number.isFinite(instant) ? [new Date(instant).toISOString()] : [];
  });
}

function timeText(time: CalendarInviteTime | null, deviceZone: string): string {
  if (!time) return "";
  if (!time.instant) return time.zone ? `${time.wall} (${time.zone})` : time.wall;
  const zone = time.zone && isNamedTimeZone(time.zone) && time.zone !== "UTC" ? time.zone : deviceZone;
  return `${wallTimeOf(time.instant, zone).replace("T", " ")} (${zone})`;
}

function toInvite(event: Property[], method: string, offsets: Map<string, string>): CalendarInvite | null {
  const find = (name: string) => event.find((item) => item.name === name);
  const start = readTime(find("DTSTART"), offsets);
  if (!start) return null;
  const organizer = find("ORGANIZER");
  const address = organizer?.value.replace(/^mailto:/iu, "") ?? "";
  const name = organizer?.parameters.CN ?? "";
  return {
    title: plain(find("SUMMARY")?.value), start,
    end: lastDay(start, readTime(find("DTEND"), offsets)) ?? addDuration(start, find("DURATION")?.value),
    location: plain(find("LOCATION")?.value),
    organizer: plain(name && address && name !== address ? `${name} <${address}>` : name || address),
    canceled: method === "CANCEL" || find("STATUS")?.value.toUpperCase() === "CANCELLED",
  };
}

function readTime(item: Property | undefined, offsets: Map<string, string>): CalendarInviteTime | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/u.exec(item?.value ?? "");
  if (!item || !match) return null;
  const date = `${match[1]}-${match[2]}-${match[3]}`;
  if (!Number.isFinite(resolveInstant(`${date}T${match[4] ?? "00"}:${match[5] ?? "00"}`, "UTC"))) return null;
  if (!match[4]) return { instant: null, wall: date, zone: null };
  const wall = `${date} ${match[4]}:${match[5]}`;
  const name = match[7] ? "UTC" : item.parameters.TZID?.trim() ?? "";
  const zone = windowsTimeZone(name) ?? ianaZone(name);
  const offset = offsets.get(name);
  const at = zone ? resolveInstant(wall.replace(" ", "T"), zone)
    : offset ? resolveInstant(`${wall.replace(" ", "T")}${offset}`) : Number.NaN;
  return {
    instant: Number.isFinite(at) ? new Date(at).toISOString() : null, wall,
    zone: zone ?? (name ? plain(name).replace(/[()]/gu, "") : null),
  };
}

/** The end of whole days is the day after the last one (RFC 5545); one day alone needs no end. */
export function lastDay(
  start: CalendarInviteTime, end: CalendarInviteTime | null,
): CalendarInviteTime | null {
  if (!end || start.wall.length > 10 || end.wall.length > 10) return end;
  const last = new Date(Date.parse(`${end.wall}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return last > start.wall ? { ...end, wall: last } : null;
}

/** Some programs put a path in front: `/freeassociation.sourceforge.net/Asia/Shanghai`. */
function ianaZone(name: string): string | undefined {
  const candidates = [name, name.split("/").slice(-2).join("/")];
  return candidates.find((value) => isNamedTimeZone(value) && isIanaTimeZone(value));
}

/** Zones an invitation defines itself, when one offset holds all year. */
function fixedZoneOffsets(lines: string[]): Map<string, string> {
  const result = new Map<string, string>();
  let id = "";
  let found = new Set<string>();
  for (const line of lines) {
    const item = property(line);
    if (item?.name === "BEGIN" && item.value === "VTIMEZONE") { id = ""; found = new Set(); }
    else if (item?.name === "TZID") id = item.value.trim();
    else if (item?.name === "TZOFFSETTO") found.add(item.value);
    else if (item?.name === "END" && item.value === "VTIMEZONE" && id && found.size === 1) {
      const offset = /^([+-]\d{2})(\d{2})/u.exec([...found][0]!);
      if (offset) result.set(id, `${offset[1]}:${offset[2]}`);
    }
  }
  return result;
}

function addDuration(start: CalendarInviteTime, value: string | undefined): CalendarInviteTime | null {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/u.exec(value ?? "");
  if (!match || !start.instant || !start.zone) return null;
  const minutes = Number(match[1] ?? 0) * 1_440 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
  return minutes > 0
    ? { ...start, instant: new Date(Date.parse(start.instant) + minutes * 60_000).toISOString() } : null;
}

function property(line: string): Property | null {
  const match = /^([A-Za-z0-9-]+)((?:;[A-Za-z0-9-]+=(?:"[^"]*"|[^;:"]*))*):(.*)$/u.exec(line);
  if (!match) return null;
  const parameters: Record<string, string> = {};
  for (const [, name, quoted, bare] of match[2]!.matchAll(/;([A-Za-z0-9-]+)=(?:"([^"]*)"|([^;:"]*))/gu)) {
    parameters[name!.toUpperCase()] = quoted ?? bare ?? "";
  }
  return { name: match[1]!.toUpperCase(), parameters, value: match[3]!.trim() };
}

/** One line of text: a line break inside a value must not look like the next line of the block. */
function plain(value: string | undefined): string {
  return (value ?? "").replace(/\\[nN]/gu, " ").replace(/\\([\\;,])/gu, "$1")
    .replace(/\s+/gu, " ").trim().slice(0, 500);
}
