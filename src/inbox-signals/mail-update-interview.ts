import type { InterviewInput, InterviewRound, InterviewStatus } from "../tracker/child-types.js";
import { isNamedTimeZone, resolveInstant, wallTimeOf } from "../tracker/zoned-instant.js";
import { readCalendarInviteStarts } from "./calendar-invite.js";
import { checkMailTime, TIME_NOT_SET } from "./mail-time-check.js";
import { nextInterviewRound } from "./mail-tracker-rules.js";
import { requireQuote } from "./mail-update-evidence.js";
import type { MailUpdateInput, MailUpdateNote } from "./mail-update-types.js";

export interface MailInterview { next: InterviewInput; timeQuote: string | null; notes: MailUpdateNote[] }

export interface InterviewSource {
  value: NonNullable<MailUpdateInput["interview"]>;
  current: InterviewRound | null;
  status: InterviewStatus;
  rounds: readonly InterviewRound[];
  texts: readonly string[];
  deviceZone: string;
  now: number;
  /** Refuses a doubtful value once; true when the same value is given again, so that the card tells the user. */
  disputed(problem: string | null, value: string): boolean;
  /** The user typed the time themselves. */
  typed?: boolean;
  /** The day the text was sent, when it is not today. */
  sentOn?: string | undefined;
}

/** The interview a mail describes. What the mail leaves out keeps the saved value, or stays empty. */
export function interviewFromMail(input: InterviewSource): MailInterview {
  const { value, current, texts } = input;
  if (value.locationOrLink) requireQuote(texts, value.locationOrLink, "地点或链接");
  if (value.interviewer) requireQuote(texts, value.interviewer, "面试官");
  const time = value.startsAt ? mailTime(value, value.startsAt, input) : null;
  return {
    timeQuote: time ? value.timeQuote ?? null : null,
    notes: time?.notes ?? [],
    next: {
      roundNumber: value.roundNumber ?? current?.roundNumber ?? nextInterviewRound(input.rounds),
      interviewType: value.interviewType ?? current?.interviewType ?? "other",
      scheduledAt: time?.scheduledAt ?? current?.scheduledAt ?? null,
      timezone: time?.timezone ?? current?.timezone ?? input.deviceZone,
      durationMinutes: value.durationMinutes ?? time?.duration ?? current?.durationMinutes ?? null,
      locationOrLink: value.locationOrLink ?? current?.locationOrLink ?? null,
      interviewer: value.interviewer ?? current?.interviewer ?? null,
      status: input.status,
    },
  };
}

function mailTime(
  value: NonNullable<MailUpdateInput["interview"]>, startsAt: string, input: InterviewSource,
): { scheduledAt: string; timezone: string; duration: number | null; notes: MailUpdateNote[] } {
  if (input.typed) {
    const passed = input.status === "scheduled" && resolveInstant(startsAt, input.deviceZone) < input.now;
    return { scheduledAt: startsAt, timezone: input.deviceZone, duration: null, notes: passed ? ["time_passed"] : [] };
  }
  if (!value.timeQuote) throw new Error("填写 startsAt 时必须用 timeQuote 逐字给出写时间的原文");
  const source = requireQuote(input.texts, value.timeQuote, "timeQuote ");
  const invites = readCalendarInviteStarts(source);
  if (value.timezoneQuote) requireQuote(input.texts, value.timezoneQuote, "timezoneQuote ");
  const timezone = value.timezone?.trim() || input.deviceZone;
  if (!isNamedTimeZone(timezone)) throw new Error("面试时区无效：必须是 IANA 时区，例如 Asia/Shanghai");
  const instant = resolveInstant(startsAt, timezone);
  if (!Number.isFinite(instant)) throw new Error("startsAt 无效：请写成 2026-12-28T14:00，时区另填 timezone");
  const invited = invites.includes(new Date(instant).toISOString());
  if (invites.length > 0 && !invited) {
    const times = invites.map((item) => `${wallTimeOf(item, timezone).replace("T", " ")} (${timezone})`).join("、");
    throw new Error(`邮件里的日历邀请写的开始时间是 ${times}，请按它填写`);
  }
  const check = checkMailTime({
    source, quote: value.timeQuote, instant, day: startsAt.slice(0, 10), timezone, timezoneQuote: value.timezoneQuote,
    deviceZone: input.deviceZone, now: input.now, kind: "event", known: input.current?.scheduledAt ?? null, duration: value.durationMinutes,
    chosen: invited || source !== input.texts.at(-1), sentOn: input.sentOn,
  });
  const zoneKnown = Boolean(value.timezoneQuote) || invited || check.zoneStated;
  const deviceClock = resolveInstant(startsAt.trim().replace(/(?:[zZ]|[+-]\d{2}:?\d{2})$/u, ""), input.deviceZone);
  if (!zoneKnown && (instant !== deviceClock || timezone !== input.deviceZone)) {
    throw new Error("原文没有写明时区时不要猜 timezone 或时差；有写明时用 timezoneQuote 逐字给出原文");
  }
  // An invitation is exact; the words around it only add the length.
  const doubted = check.problem ?? (check.open ? TIME_NOT_SET : null);
  const differs = invited ? false : input.disputed(doubted, `${timezone} ${startsAt} ${value.timeQuote}`);
  return {
    scheduledAt: startsAt.trim(), timezone, duration: check.duration,
    notes: [
      ...zoneKnown ? [] : ["zone_not_stated" as const],
      ...differs ? [check.open ? "time_not_set" as const : "time_differs" as const] : [],
      ...invited ? [] : check.notes,
      ...instant < input.now && input.status === "scheduled" ? ["time_passed" as const] : [],
    ],
  };
}
