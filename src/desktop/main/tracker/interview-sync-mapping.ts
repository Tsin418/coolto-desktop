import type { InterviewInput, InterviewRound } from "../../../tracker/child-types.js";
import type { LocalEntity } from "../sync/local-sync-types.js";
import {
  childBase, dateString, enumValue, integer, nullableDate, nullableInteger,
  nullableString, requiredString,
} from "./tracker-mapping-utils.js";
import { isNamedTimeZone, resolveInstant } from "./zoned-instant.js";

const TYPES = ["phone", "video", "onsite", "hr", "technical", "case", "other"] as const;
const STATUSES = ["scheduled", "completed", "canceled"] as const;

export function toInterview(entity: LocalEntity): InterviewRound {
  const value = entity.payload;
  return {
    ...childBase(entity),
    roundNumber: integer(value.roundNumber, "interview.roundNumber", 1),
    interviewType: enumValue(value.interviewType, TYPES, "interview.interviewType"),
    scheduledAt: nullableDate(value.scheduledAt, "interview.scheduledAt"),
    timezone: requiredString(value.timezone, "interview.timezone"),
    durationMinutes: nullableInteger(value.durationMinutes, "interview.durationMinutes"),
    locationOrLink: nullableString(value.locationOrLink, "interview.locationOrLink"),
    interviewer: nullableString(value.interviewer, "interview.interviewer"),
    status: enumValue(value.status, STATUSES, "interview.status"),
  };
}

/**
 * `storedTimezone` is the zone already saved on the row being updated: rows saved
 * before IANA validation may hold one (e.g. "Beijing Time") and must stay editable
 * while it is left unchanged. New or changed zones must be IANA.
 */
export function validateInterview(input: InterviewInput, storedTimezone?: string): InterviewInput {
  const timezone = input.timezone.trim();
  const legacyZone = timezone !== "" && timezone === storedTimezone?.trim();
  if (!Number.isInteger(input.roundNumber) || input.roundNumber < 1) throw new Error("面试轮次必须大于 0");
  if (!TYPES.includes(input.interviewType)) throw new Error("面试类型无效");
  if (!STATUSES.includes(input.status)) throw new Error("面试状态无效");
  if (!legacyZone && !isNamedTimeZone(timezone)) throw new Error("面试时区无效：必须是 IANA 时区，例如 Asia/Shanghai");
  if (input.scheduledAt && !Number.isFinite(resolveInstant(input.scheduledAt, timezone))) {
    throw new Error("面试时间无效：必须是含时刻的 ISO-8601 时间；无时区偏移时按面试时区解释");
  }
  if (input.durationMinutes != null && (
    !Number.isInteger(input.durationMinutes) || input.durationMinutes < 1 || input.durationMinutes > 1440
  )) throw new Error("面试时长必须为 1–1440 分钟");
  return { ...input, timezone };
}

/** Stores the instant as UTC ISO: a wall time without offset belongs to the interview's zone. */
function scheduledInstant(value: InterviewInput): string | null {
  if (!value.scheduledAt) return null;
  return new Date(resolveInstant(value.scheduledAt, value.timezone)).toISOString();
}

export function interviewWritePayload(
  applicationId: string, input: InterviewInput, storedTimezone?: string,
) {
  const value = validateInterview(input, storedTimezone);
  return {
    applicationId, roundNumber: value.roundNumber, interviewType: value.interviewType,
    scheduledAt: scheduledInstant(value), timezone: value.timezone,
    durationMinutes: value.durationMinutes ?? null,
    locationOrLink: value.locationOrLink?.trim() || null,
    interviewer: value.interviewer?.trim() || null, status: value.status,
  };
}

export function localInterview(
  id: string, applicationId: string, input: InterviewInput, now: string,
  previous?: InterviewRound,
): Record<string, unknown> {
  return {
    id, ...interviewWritePayload(applicationId, input, previous?.timezone), entityVersion: previous?.entityVersion ?? 1,
    createdAt: previous?.createdAt ?? dateString(now, "now"), updatedAt: now,
  };
}

