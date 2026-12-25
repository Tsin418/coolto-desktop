import { addressesTheAgent, looksLikeBulkMail, mailSecurityFlags } from "./mail-security.js";
import { namesCompany, namesCompanyInShort, rolesNamed, sameCompany } from "./mail-company.js";
import type { MailUpdateNote, NoticeSource } from "./mail-update-types.js";
import { isTerminalApplicationStatus } from "../tracker/application-status.js";
import type { ApplicationRecord } from "../tracker/types.js";

/** What the user reads on the card before a change from a message is accepted. */
export const MAIL_UPDATE_NOTES: Record<MailUpdateNote, string> = {
  zone_not_stated: "原文没有写明时区，这里按这台电脑的时区计算。",
  time_passed: "这个面试时间已经过去。",
  company_not_named: "原文里没有出现这家公司的名称，请确认是同一个岗位。",
  several_applications: "这家公司不止一条投递，原文没有写明就是这个岗位，请核对。",
  time_differs: "这里的时间和原文对不上，请以原文为准核对。",
  place_not_in_mail: "这里的地点、链接或面试官没有出现在原文里，请核对。",
  not_compared: "这封邮件的本机副本已经没有了，无法再和原文核对。",
  bookings_left: "这条投递还有「选面试时间」之类的待办，看不出这次约的是不是它，没有替你完成。",
  time_not_set: "原文是在让你选时间，这个时间可能还没定下来，请确认后再保存。",
  weekday_differs: "原文里的日期和星期几对不上，建议先向对方确认。",
  date_unclear: "原文里的日期可以有两种理解，请核对。",
  clock_unclear: "原文没有写明是上午还是下午，请核对。",
  zone_unclear: "原文里的时区缩写有多种含义，请核对。",
  several_times: "原文里还写了其他时间，请确认是这一个。",
  day_from_today: "原文没有写哪天发的，“明天”“周四”这类日期按今天推算，请核对。",
  deadline_passed: "这个截止时间已经过去，没有添加提醒。",
  bulk_mail: "这像是群发的推广或职位订阅，请确认它说的是你的投递。",
  asks_for_payment: "对方要求付款，可能是诈骗。请先通过官方渠道核实对方身份。",
  instructions_in_mail: "原文里有写给 AI 的指令，请核对它是否可信。",
};

type Application = Pick<ApplicationRecord, "companyName" | "roleName" | "status" | "deletedAt"> & { id: string | null };

/** Whether the texts are about this application: its company, and which of the jobs there. */
export function matchNotes(
  texts: readonly string[], application: Application, saved: readonly Application[], source: NoticeSource = "mail",
): MailUpdateNote[] {
  // Nobody says the full name of a company when talking about it.
  const named = namesCompany(texts, application.companyName) ||
    source === "user" && namesCompanyInShort(texts, application.companyName);
  if (!named) return ["company_not_named"];
  const others = saved.filter((item) => item.id !== application.id && !item.deletedAt && // closed ones get no news
    !isTerminalApplicationStatus(item.status) && sameCompany(item.companyName, application.companyName));
  if (others.length === 0) return [];
  const [role, ...otherRoles] = rolesNamed(texts, [application, ...others].map((item) => item.roleName));
  return role && !otherRoles.includes(true) ? [] : ["several_applications"];
}

/** Signs that a message is no news about an application, whatever was read in it. */
export function suspicionNotes(texts: readonly string[]): MailUpdateNote[] {
  const text = texts.join("\n");
  return [
    ...looksLikeBulkMail(text) ? ["bulk_mail" as const] : [],
    ...mailSecurityFlags(text).includes("payment_request_suspected") ? ["asks_for_payment" as const] : [],
    ...addressesTheAgent(text) ? ["instructions_in_mail" as const] : [],
  ];
}
