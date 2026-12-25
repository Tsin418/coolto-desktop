import type { AgentHarnessServices } from "../agent-task/agent-harness-services.js";
import type { InterviewInput, InterviewRound } from "../tracker/child-types.js";
import { resolveInstant, wallTimeOf } from "../tracker/zoned-instant.js";
import { readCalendarInviteStarts } from "./calendar-invite.js";
import { InboxMailEvents } from "./inbox-mail-events.js";
import type { ExternalSignalV1 } from "./inbox-signal-types.js";
import { checkMailTime, TIME_NOT_SET } from "./mail-time-check.js";
import { plainTimeText } from "./mail-times.js";
import { textWithQuote } from "./mail-update-evidence.js";
import type { MailUpdateNote } from "./mail-update-types.js";
import { readZoneWords } from "./mail-zone-words.js";

const SENDER_TIME = /, sender's time [\d: -]+$/mu;
const deviceZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The mail behind a signal with its header lines; null when its seven-day copy is gone. */
export async function signalMailText(harness: AgentHarnessServices, signal: ExternalSignalV1): Promise<string | null> {
  const mail = await new InboxMailEvents(harness).read(signal.taskId, signal.eventId).catch(() => null);
  if (!mail) return null;
  const { sender, subject, receivedAt, bodyText } = mail.message;
  const received = wallTimeOf(receivedAt, deviceZone()).replace("T", " ");
  const there = senderClock(receivedAt, bodyText)?.replace("T", " ") ?? received;
  const date = `${received} (${deviceZone()})${there.slice(0, 10) === received.slice(0, 10) ? "" : `, sender's time ${there}`}`;
  return `From: ${sender}\nSubject: ${subject}\nDate: ${date}\n\n${bodyText}`;
}

/** "Tomorrow" counts from the day where the sender is; the only zone a mail names tells where that is. */
function senderClock(receivedAt: string, text: string): string | null {
  const meanings = new Map(readZoneWords(plainTimeText(text)).map(({ meaning }) => [JSON.stringify(meaning), meaning]));
  const [meaning] = meanings.values();
  if (!meaning || meanings.size > 1) return null;
  if (meaning.zones[0]) return wallTimeOf(receivedAt, meaning.zones[0]);
  return meaning.offsets.length === 1
    ? new Date(Date.parse(receivedAt) + meaning.offsets[0]! * 60_000).toISOString().slice(0, 16) : null;
}

/**
 * Compares the interview the Agent read in a connected mailbox with that mail. A value the mail does
 * not bear out is refused once; given again, it reaches the card with a warning.
 */
export function signalInterviewNotes(input: {
  mail: string; current: InterviewRound | null; next: InterviewInput; disputed: Set<string>; now?: number;
}): MailUpdateNote[] {
  const { mail, current, next, disputed } = input;
  const now = input.now ?? Date.now();
  const doubt = (problem: string | null, note: MailUpdateNote): MailUpdateNote[] => {
    if (!problem) return [];
    const value = JSON.stringify([note, next.scheduledAt, next.timezone, next.locationOrLink, next.interviewer]);
    if (disputed.has(value)) return [note];
    disputed.add(value);
    throw new Error(`${problem}。请改正；确认原值无误时再用同样的内容调用一次，卡片会提醒用户核对`);
  };
  const missing = [
    [next.locationOrLink, current?.locationOrLink], [next.interviewer, current?.interviewer],
  ].find(([value, saved]) => value && value !== saved && !textWithQuote([mail], value))?.[0];
  const notes = doubt(missing ? `“${missing}”没有逐字出现在邮件里` : null, "place_not_in_mail");
  const instant = next.scheduledAt ? resolveInstant(next.scheduledAt, next.timezone) : Number.NaN;
  if (!Number.isFinite(instant) || current?.scheduledAt && resolveInstant(current.scheduledAt, current.timezone) === instant) return notes;
  const passed = instant < now ? ["time_passed" as const] : [];
  const invites = readCalendarInviteStarts(mail);
  if (invites.length > 0) {
    const known = invites.includes(new Date(instant).toISOString());
    return [...notes, ...passed, ...doubt(known ? null : `邮件里的日历邀请写的开始时间是 ${invites.join("、")}`, "time_differs")];
  }
  const read = (source: string) => checkMailTime({
    source, instant, day: next.scheduledAt!.slice(0, 10), timezone: next.timezone, deviceZone: deviceZone(), now,
    kind: "event", known: current?.scheduledAt ?? null, duration: next.durationMinutes ?? undefined,
  });
  const there = read(mail);
  // Someone here can also write a time for another zone, so the day here is possible too, but not certain.
  const here = there.problem ? read(mail.replace(SENDER_TIME, "")) : there;
  const check = here.problem ? there : { ...here, notes: here === there ? here.notes : [...here.notes, "date_unclear" as const] };
  const otherZone = resolveInstant(wallTimeOf(new Date(instant).toISOString(), next.timezone), deviceZone()) !== instant;
  const guessed = !check.problem && !check.zoneStated && otherZone
    ? `邮件没有写明时区，timezone 不能填 ${next.timezone}；请先询问用户` : null;
  return [
    ...notes, ...passed, ...doubt(check.problem ?? guessed, "time_differs"), ...doubt(check.open ? TIME_NOT_SET : null, "time_not_set"),
    ...check.zoneStated || otherZone ? [] : ["zone_not_stated" as const], ...check.notes,
  ];
}
