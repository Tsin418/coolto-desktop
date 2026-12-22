import type { UnreadableKind, UnreadableRecords } from "@desktop/types";

import { joinWords, translateFormat } from "../i18n/locale";

const LABELS: Record<UnreadableKind, string> = {
  profile: "个人信息 {count} 项",
  experience: "经历 {count} 项",
  job: "目标岗位 {count} 项",
  resume: "已保存的简历 {count} 项",
  application: "投递记录 {count} 项",
  applicationDetail: "面试、笔记、提醒或状态记录 {count} 项",
  preference: "偏好 {count} 项",
  draft: "简历草稿 {count} 项",
  conversation: "对话 {count} 项",
  originalFile: "原始简历文件 {count} 项",
};

/** What the lists leave out, or nothing when everything can be read. */
export function unreadableRecordsText(records: UnreadableRecords): string | undefined {
  const parts = (Object.keys(LABELS) as UnreadableKind[])
    .flatMap((kind) => records[kind] ? [translateFormat(LABELS[kind], { count: records[kind] })] : []);
  return parts.length > 0 ? joinWords(parts) : undefined;
}
