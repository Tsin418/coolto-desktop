import type {
  InterviewStatus,
  InterviewType,
  NoteType,
  ReminderStatus,
  TrackerChildKind,
  TrackerMutationKind,
} from "@desktop/types";
import { resolveInstant, wallTimeOf } from "../../../../tracker/zoned-instant.js";
import { localizedRecord, translate } from "../i18n/locale";

export const INTERVIEW_TYPE_LABELS = localizedRecord<InterviewType>({
  phone: "电话面试", video: "视频面试", onsite: "现场面试", hr: "HR 面试",
  technical: "技术面试", case: "案例面试", group: "群面", ai: "AI 面试", assessment: "笔试/测评",
  other: "其他",
});
/** A map or a test page is no meeting to enter. */
export function interviewLinkLabel(type: InterviewType): string {
  return translate(type === "onsite" || type === "assessment" ? "打开链接" : "进入会议");
}
export const INTERVIEW_STATUS_LABELS = localizedRecord<InterviewStatus>({
  scheduled: "已安排", completed: "已完成", canceled: "已取消",
});
export const NOTE_TYPE_LABELS = localizedRecord<NoteType>({
  general: "普通记录", interview: "面试记录", follow_up: "跟进记录", company: "公司信息",
});
export const REMINDER_STATUS_LABELS = localizedRecord<ReminderStatus>({
  scheduled: "待提醒", delivered: "已送达", dismissed: "已忽略", canceled: "已取消",
});

/** Whole sentences: "Confirm Add Notes?" is what a title put together from two labels says. */
export const PROPOSAL_TITLES = localizedRecord<`${TrackerMutationKind}_${TrackerChildKind}`>({
  create_interview: "确认新增面试？", update_interview: "确认修改面试？", delete_interview: "确认删除面试？",
  create_note: "确认新增笔记？", update_note: "确认修改笔记？", delete_note: "确认删除笔记？",
  create_reminder: "确认新增提醒？", update_reminder: "确认修改提醒？", delete_reminder: "确认删除提醒？",
});

/** The `datetime-local` value of an instant on the clock of `timeZone`, or of this computer. */
export function localDateTime(value: string | null | undefined, timeZone?: string): string {
  if (!value) return "";
  if (timeZone) return wallTimeOf(value, timeZone);
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

/** Reads a `datetime-local` value on the clock of `timeZone`, or of this computer. */
export function isoFromLocal(value: string, timeZone?: string): string | null {
  if (!value) return null;
  const time = resolveInstant(value, timeZone);
  if (!Number.isFinite(time)) throw new Error(translate("日期时间无效"));
  return new Date(time).toISOString();
}
