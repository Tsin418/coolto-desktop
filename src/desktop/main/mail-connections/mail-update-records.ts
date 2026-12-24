import { comparable, relatedCompany, sameCompany } from "../../../inbox-signals/mail-company.js";
import { requireQuote } from "../../../inbox-signals/mail-update-evidence.js";
import type { MailDeadline, NewApplicationNames } from "../../../inbox-signals/mail-update-types.js";
import type { ReminderInput } from "../../../tracker/child-types.js";
import type { ApplicationRecord } from "../../../tracker/types.js";

export type UpdateSubject =
  Pick<ApplicationRecord, "companyName" | "roleName" | "status" | "pendingConfirmation" | "deletedAt"> & { id: string | null };

/** An application the tracker does not know yet; `texts` have to name its company and role. */
export function newSubject(
  names: NewApplicationNames | undefined, saved: readonly ApplicationRecord[], texts: string[] | null,
): UpdateSubject {
  const [companyName, roleName] = [names?.companyName, names?.roleName].map((value) => value?.replace(/\s+/gu, " ").trim());
  if (!companyName || !roleName) throw new Error("请填写 applicationRef，或在「投递与面试」里没有这条投递时填写 newApplication 的公司和岗位");
  if (texts) {
    requireQuote(texts, companyName, "newApplication.companyName ");
    requireQuote(texts, roleName, "newApplication.roleName ");
  }
  assertNotRecorded({ companyName, roleName }, saved, texts !== null);
  return { id: null, companyName, roleName, status: "applied", pendingConfirmation: false, deletedAt: null };
}

/** `spoken`: the name can be the short one people say, 字节 for 字节跳动. */
export function assertNotRecorded(
  { companyName, roleName }: NewApplicationNames, saved: readonly ApplicationRecord[], spoken = false,
): void {
  const known = saved.find((item) => !item.deletedAt && comparable(item.roleName) === comparable(roleName) &&
    (sameCompany(item.companyName, companyName) || spoken && relatedCompany(companyName, item.companyName)));
  if (known) throw new Error(`「投递与面试」里已经有「${known.companyName} · ${known.roleName}」，请选择那条投递`);
}

/** Two things can be due on one day; the same one is worded alike, before the date in its reminder. */
export function sameTask(savedTitle: string, title: string): boolean {
  const [saved, found] = [savedTitle.split(" · ")[0]!, title].map(comparable);
  return saved!.includes(found!) || found!.includes(saved!);
}

export function reminderInput(value: MailDeadline, deviceZone: string): ReminderInput {
  const due = value.dueText.replace(` (${deviceZone})`, "");
  return {
    interviewRoundId: null, title: `${value.title} · ${due}`, remindAt: value.remindAt,
    status: "scheduled", deliveredAt: null, dueAt: value.dueAt,
  };
}
