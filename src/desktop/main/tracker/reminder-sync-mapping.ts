import type { Reminder, ReminderInput } from "../../../tracker/child-types.js";
import { reminderInstant } from "../../../tracker/reminder-schedule.js";
import type { LocalEntity } from "../sync/local-sync-types.js";
import { childBase, dateString, enumValue, nullableDate, nullableString } from "./tracker-mapping-utils.js";

const STATUSES = ["scheduled", "delivered", "dismissed", "canceled"] as const;

export function toReminder(entity: LocalEntity): Reminder {
  return {
    ...childBase(entity),
    interviewRoundId: nullableString(entity.payload.interviewRoundId, "reminder.interviewRoundId"),
    title: typeof entity.payload.title === "string" && entity.payload.title.trim()
      ? entity.payload.title : malformed("reminder.title"),
    remindAt: reminderInstant(dateString(entity.payload.remindAt, "reminder.remindAt")),
    status: enumValue(entity.payload.status, STATUSES, "reminder.status"),
    deliveredAt: nullableDate(entity.payload.deliveredAt, "reminder.deliveredAt"),
    ...entity.payload.dueAt ? { dueAt: dateString(entity.payload.dueAt, "reminder.dueAt") } : {},
    ...typeof entity.payload.link === "string" && entity.payload.link ? { link: entity.payload.link } : {},
  };
}

export function reminderWritePayload(applicationId: string, input: ReminderInput, previous?: Reminder) {
  const title = input.title.trim();
  if (!title || [...title].length > 240) throw new Error("提醒标题应为 1–240 字");
  const remindAt = reminderInstant(input.remindAt);
  if (!STATUSES.includes(input.status)) throw new Error("提醒状态无效");
  if (input.deliveredAt && !Number.isFinite(Date.parse(input.deliveredAt))) {
    throw new Error("提醒送达时间无效");
  }
  const dueAt = input.dueAt === undefined ? previous?.dueAt : input.dueAt;
  if (dueAt && !Number.isFinite(Date.parse(dueAt))) throw new Error("截止时间无效");
  const link = input.link === undefined ? previous?.link : input.link;
  if (link && !/^https:\/\/\S{1,2000}$/u.test(link)) throw new Error("链接应以 https 开头");
  return {
    ...dueAt ? { dueAt } : {},
    ...link ? { link } : {},
    applicationId, interviewRoundId: input.interviewRoundId?.trim() || null,
    title, remindAt, status: input.status,
    deliveredAt: input.deliveredAt ?? null,
  };
}

export function localReminder(
  id: string, applicationId: string, input: ReminderInput, now: string,
  previous?: Reminder,
): Record<string, unknown> {
  return {
    id, ...reminderWritePayload(applicationId, input, previous), entityVersion: previous?.entityVersion ?? 1,
    createdAt: previous?.createdAt ?? now, updatedAt: now,
  };
}

function malformed(label: string): never {
  throw new Error(`Malformed ${label}`);
}
