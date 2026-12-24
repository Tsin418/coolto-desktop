import type { RestoreCount, RestoreKind } from "@desktop/types";

import { MAX_DELIVERY_RESUME_FILES } from "../../../../delivery-resume-files/limits.js";
import { MAX_FOLLOWED } from "../../../../job-search/followed-companies.js";
import { translate, translateFormat } from "../i18n/locale.js";

const LABELS: Record<RestoreKind, string> = {
  profile: "个人资料", preference: "偏好", experience: "经历", jd: "保存的岗位", resume: "已保存的简历", draft: "简历草稿",
  application: "投递", interview: "面试", note: "笔记", reminder: "提醒", conversation: "对话",
  material: "材料", delivery_file: "原始简历文件", answer: "投递常用答案",
  apply_draft: "投递时写的文字", followed_company: "关注的公司",
  job_search: "找岗位的设置", reminder_off: "面试提醒开关",
};

export interface RestoreRow {
  kind: RestoreKind;
  label: string;
  text: string;
}

/** One line per kind of data. `done` words it as a result instead of a plan. */
export function restoreRows(counts: readonly RestoreCount[], done: boolean): RestoreRow[] {
  return counts.map((count) => ({
    kind: count.kind, label: LABELS[count.kind],
    text: [
      count.added > 0 ? translateFormat(done ? "已恢复 {count}" : "新增 {count}", { count: count.added }) : "",
      count.existing > 0 ? translateFormat("已有 {count}，保持不变", { count: count.existing }) : "",
      count.noRoom > 0 ? noRoomText(count) : "",
      count.invalid > 0 ? translateFormat(count.listUnreadable
        ? "{count} 项无法恢复：这台电脑上的列表读不出来" : "{count} 项无法读取，已跳过", { count: count.invalid }) : "",
    ].filter(Boolean).join(translate("；")),
  }));
}

function noRoomText({ kind, noRoom: count }: RestoreCount): string {
  return kind === "followed_company"
    ? translateFormat("{count} 家放不下，最多关注 {max} 家", { count, max: MAX_FOLLOWED })
    : translateFormat("{count} 份放不下，最多保存 {max} 份", { count, max: MAX_DELIVERY_RESUME_FILES });
}

export function restorableCount(counts: readonly RestoreCount[]): number {
  return counts.reduce((total, count) => total + count.added, 0);
}
