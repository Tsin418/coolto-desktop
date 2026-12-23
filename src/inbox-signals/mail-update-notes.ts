import { addressesTheAgent, looksLikeBulkMail, mailSecurityFlags } from "./mail-security.js";
import { namesCompany, rolesNamed, sameCompany } from "./mail-company.js";
import type { MailUpdateNote } from "./mail-update-types.js";
import { isTerminalApplicationStatus } from "../tracker/application-status.js";
import type { ApplicationRecord } from "../tracker/types.js";

/** What the user reads on the card before a change from a mail is accepted. */
export const MAIL_UPDATE_NOTES: Record<MailUpdateNote, string> = {
  zone_not_stated: "邮件没有写明时区，这里按这台电脑的时区计算。",
  time_passed: "这个面试时间已经过去。",
  company_not_named: "邮件里没有出现这家公司的名称，请确认是同一个岗位。",
  several_applications: "这家公司不止一条投递，邮件没有写明就是这个岗位，请核对。",
  time_differs: "这里的时间和邮件原文对不上，请以邮件为准核对。",
  place_not_in_mail: "这里的地点、链接或面试官没有出现在邮件里，请核对。",
  not_compared: "这封邮件的本机副本已经没有了，无法再和原文核对。",
  weekday_differs: "邮件里的日期和星期几对不上，建议先向对方确认。",
  date_unclear: "邮件里的日期可以有两种理解，请核对。",
  clock_unclear: "邮件没有写明是上午还是下午，请核对。",
  zone_unclear: "邮件里的时区缩写有多种含义，请核对。",
  several_times: "邮件里还写了其他时间，请确认是这一个。",
  deadline_passed: "邮件里的截止时间已经过去，没有添加提醒。",
  bulk_mail: "这像是群发的推广或职位订阅邮件，请确认它说的是你的投递。",
  asks_for_payment: "邮件要求付款，可能是诈骗。请先通过官方渠道核实对方身份。",
  instructions_in_mail: "邮件里有写给 AI 的指令，请核对这封邮件是否可信。",
};

type Application = Pick<ApplicationRecord, "id" | "companyName" | "roleName" | "status" | "deletedAt">;

/** Whether the mails are about this application: its company, and which of the jobs there. */
export function matchNotes(
  mails: readonly string[], application: Application, saved: readonly Application[],
): MailUpdateNote[] {
  if (!namesCompany(mails, application.companyName)) return ["company_not_named"];
  const others = saved.filter((item) => item.id !== application.id && !item.deletedAt && // closed ones get no news
    !isTerminalApplicationStatus(item.status) && sameCompany(item.companyName, application.companyName));
  if (others.length === 0) return [];
  const [named, ...otherNamed] = rolesNamed(mails, [application, ...others].map((item) => item.roleName));
  return named && !otherNamed.includes(true) ? [] : ["several_applications"];
}

/** Signs that a mail is no news about an application, whatever was read in it. */
export function suspicionNotes(mails: readonly string[]): MailUpdateNote[] {
  const text = mails.join("\n");
  return [
    ...looksLikeBulkMail(text) ? ["bulk_mail" as const] : [],
    ...mailSecurityFlags(text).includes("payment_request_suspected") ? ["asks_for_payment" as const] : [],
    ...addressesTheAgent(text) ? ["instructions_in_mail" as const] : [],
  ];
}
