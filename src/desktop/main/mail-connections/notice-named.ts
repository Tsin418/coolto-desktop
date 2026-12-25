import { comparable, companyFinder, companyNames, namesCompanyInShort, relatedCompany, rolesNamed } from "../../../inbox-signals/mail-company.js";
import type { NoticeReading } from "../../../inbox-signals/notice-reading.js";
import { noticeSource } from "../../../inbox-signals/notice-source.js";
import { isTerminalApplicationStatus } from "../../../tracker/application-status.js";
import type { ApplicationRecord } from "../../../tracker/types.js";
import type { NoticeApplicationView } from "../../shared/types/notices.js";

/** The applications at the company a notice names, and the one it is about when that is certain. */
export function namedIn(text: string, saved: readonly ApplicationRecord[], names: NoticeReading["names"]) {
  const inShort = noticeSource(text) === "user";
  const from = names.companyName;
  const named = companyFinder([text]);
  // A job taken from a chat often has the company inside its title: "深圳 飞鸟云 资深后端开发".
  const brand = from ? comparable(companyNames(from).at(-1) ?? from) : "";
  const inTitle = (item: ApplicationRecord): boolean => [...brand].length >= 3 && comparable(item.roleName).includes(brand);
  const company = saved.filter((item) => named(item.companyName) ||
    inShort && namesCompanyInShort([text], item.companyName) || from && relatedCompany(from, item.companyName) || inTitle(item));
  // An address in the park of another employer names that one too; the sender counts.
  const sent = from ? company.filter((item) => relatedCompany(from, item.companyName) || inTitle(item)) : company;
  const roles = rolesNamed([text], sent.map((item) => item.roleName));
  const role = sent.filter((_, index) => roles[index]);
  const told = comparable(names.roleName ?? "");
  const alike = told ? sent.filter((item) => {
    const own = comparable(item.roleName);
    return Boolean(own) && (own.includes(told) || told.includes(own));
  }) : sent;
  // A role that is not among the saved ones may be another application.
  const candidates = role.length > 0 ? role : alike;
  const open = candidates.filter((item) => !isTerminalApplicationStatus(item.status));
  const fitting = open.length > 0 ? open : candidates;
  return { company, only: fitting.length === 1 ? fitting[0] : undefined };
}

export function choices(saved: readonly ApplicationRecord[], named: readonly ApplicationRecord[]): NoticeApplicationView[] {
  const view = ({ id, companyName, roleName, status }: ApplicationRecord): NoticeApplicationView =>
    ({ id, companyName, roleName, status });
  return [...named, ...saved.filter((item) => !named.includes(item))].map(view);
}
