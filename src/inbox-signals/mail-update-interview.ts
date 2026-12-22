import type { InterviewInput, InterviewRound } from "../tracker/child-types.js";
import { isNamedTimeZone, resolveInstant, wallTimeOf } from "../tracker/zoned-instant.js";
import { readCalendarInviteStarts } from "./calendar-invite.js";
import { nextInterviewRound } from "./mail-tracker-rules.js";
import { requireQuote } from "./mail-update-evidence.js";
import type { MailUpdateInput, MailUpdateNote } from "./mail-update-types.js";

export interface MailInterview { next: InterviewInput; timeQuote: string | null; notes: MailUpdateNote[] }

/** The interview a mail describes. What the mail leaves out keeps the saved value, or stays empty. */
export function interviewFromMail(input: {
  value: NonNullable<MailUpdateInput["interview"]>;
  current: InterviewRound | null;
  canceled: boolean;
  rounds: readonly InterviewRound[];
  texts: readonly string[];
  deviceZone: string;
  now: number;
}): MailInterview {
  const { value, current, texts } = input;
  if (value.locationOrLink) requireQuote(texts, value.locationOrLink, "地点或链接");
  if (value.interviewer) requireQuote(texts, value.interviewer, "面试官");
  const time = value.startsAt ? mailTime(value, value.startsAt, input) : null;
  return {
    timeQuote: time ? value.timeQuote! : null,
    notes: time?.notes ?? [],
    next: {
      roundNumber: value.roundNumber ?? current?.roundNumber ?? nextInterviewRound(input.rounds),
      interviewType: value.interviewType ?? current?.interviewType ?? "other",
      scheduledAt: time?.scheduledAt ?? current?.scheduledAt ?? null,
      timezone: time?.timezone ?? current?.timezone ?? input.deviceZone,
      durationMinutes: value.durationMinutes ?? current?.durationMinutes ?? null,
      locationOrLink: value.locationOrLink ?? current?.locationOrLink ?? null,
      interviewer: value.interviewer ?? current?.interviewer ?? null,
      status: input.canceled ? "canceled" : "scheduled",
    },
  };
}

function mailTime(
  value: NonNullable<MailUpdateInput["interview"]>, startsAt: string,
  input: { texts: readonly string[]; deviceZone: string; now: number },
): { scheduledAt: string; timezone: string; notes: MailUpdateNote[] } {
  if (!value.timeQuote) throw new Error("填写 startsAt 时必须用 timeQuote 逐字给出邮件里写时间的原文");
  const source = requireQuote(input.texts, value.timeQuote, "timeQuote ");
  const invites = readCalendarInviteStarts(source);
  if (value.timezoneQuote) requireQuote(input.texts, value.timezoneQuote, "timezoneQuote ");
  const timezone = value.timezone?.trim() || input.deviceZone;
  if (!isNamedTimeZone(timezone)) throw new Error("面试时区无效：必须是 IANA 时区，例如 Asia/Shanghai");
  const instant = resolveInstant(startsAt, timezone);
  if (!Number.isFinite(instant)) throw new Error("startsAt 无效：请写成 2026-12-28T14:00，时区另填 timezone");
  const zoneKnown = Boolean(value.timezoneQuote) || invites.length > 0;
  const deviceClock = resolveInstant(startsAt.trim().replace(/(?:[zZ]|[+-]\d{2}:?\d{2})$/u, ""), input.deviceZone);
  if (!zoneKnown && (instant !== deviceClock || timezone !== input.deviceZone)) {
    throw new Error("邮件没有写明时区时不要猜 timezone 或时差；有写明时用 timezoneQuote 逐字给出原文");
  }
  if (invites.length > 0 && !invites.includes(new Date(instant).toISOString())) {
    const times = invites.map((item) => `${wallTimeOf(item, timezone).replace("T", " ")} (${timezone})`).join("、");
    throw new Error(`邮件里的日历邀请写的开始时间是 ${times}，请按它填写`);
  }
  return {
    scheduledAt: startsAt.trim(), timezone,
    notes: [
      ...zoneKnown ? [] : ["zone_not_stated" as const],
      ...instant < input.now ? ["time_passed" as const] : [],
    ],
  };
}
