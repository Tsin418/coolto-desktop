import type { DesktopApprovalRequest } from "@desktop/types";

const BY_ACTION: Record<string, string> = {
  "browser.write_access": "允许填写",
  "browser.resume_upload": "放进网页",
  "agent_task.provision": "开始",
  "resume.pdf_export": "选择保存位置",
  "answer_vault.remove": "删除",
  "answer_vault.upsert": "保存",
  "experience.import": "保存",
  "experience.maintenance": "保存",
  "jd.save": "保存",
  "profile.update": "保存",
  "resume.save": "保存",
  "resume.experience.sync": "保存",
  "resume.augmented.confirm": "保留这些内容",
  "preference.upsert": "保存",
  "tracker.application_record": "保存",
  "tracker.chat_record": "保存",
  "inbox.application_update": "保存",
  "inbox.interview_update": "保存",
  "mail.tracker_update": "保存",
};
const PREFERENCE: Record<string, string> = { delete: "删除", disable: "停用", enable: "启用" };

/** What pressing the button does, in the words of the card; the Chinese text is the catalog key. */
export function approvalAcceptLabel(request: DesktopApprovalRequest): string {
  const { actionType, risk, preview } = request;
  if (actionType === "preference.change") return PREFERENCE[preview.preference?.action ?? ""] ?? "保存";
  // Before the user has sent it, there is something to check; afterwards, something to record.
  if (actionType === "browser.submission_confirm") return risk === "external" ? "我自己去提交" : "记为已投递";
  return BY_ACTION[actionType] ?? "确认";
}
