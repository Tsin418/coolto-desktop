/** What a received message tells a reply about: who to answer, under which subject, and in which language. */
import type { ReplyLang } from "./reply-types.js";

export interface ReplySource {
  /** Empty when the message names no address that takes answers. */
  to: string;
  subject: string;
  /** The sender does not take answers. */
  noReply: boolean;
}

const FROM = /^[ \t]*(?:发件人|寄件人|From)[ \t]*[:：](.*)$/imu;
const SUBJECT = /^[ \t]*(?:主题|Subject)[ \t]*[:：](.*)$/imu;
const ADDRESS = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/u;
const NO_REPLY = /^(?:no[-_.]?reply|do[-_.]?not[-_.]?reply|noreply\w*|mailer-daemon|notifications?)(?:[+@._-]|$)/iu;

export function replySource(message: string): ReplySource {
  const from = FROM.exec(message)?.[1] ?? "";
  // A display name may itself look like an address; the real one stands in the brackets.
  const address = ADDRESS.exec([...from.matchAll(/<([^<>]*)>/gu)].at(-1)?.[1] ?? from)?.[0] ?? "";
  const noReply = NO_REPLY.test(address);
  const subject = (SUBJECT.exec(message)?.[1] ?? "").trim().slice(0, 140);
  return { to: noReply ? "" : address, subject, noReply };
}

export function replySubject(subject: string, lang: ReplyLang): string {
  const own = subject.replace(/^(?:\s*(?:re|回复|答复)\s*[:：])+\s*/iu, "");
  return own ? `${lang === "zh" ? "回复：" : "Re: "}${own}` : "";
}

/** The language of a message, else of the job: Chinese wherever Chinese is written. */
export function replyLanguage(message: string, job: string): ReplyLang {
  const text = (message.trim() || job).slice(0, 4_000);
  const han = text.match(/\p{Script=Han}/gu)?.length ?? 0;
  const words = text.match(/[A-Za-z]{2,}/gu)?.length ?? 0;
  return han * 2 >= words && han > 0 ? "zh" : "en";
}

/** A name to greet, out of a field that may hold anything: "HR 王女士 138…" gives 王女士. */
export function personName(field: string | null | undefined): string {
  const bare = (field ?? "").replace(/[（(][^）)]*[）)]/gu, " ").replace(new RegExp(ADDRESS, "gu"), " ")
    .replace(/\+?\d[\d\s-]{5,}/gu, " ").replace(/\b(?:HR|HRBP|Recruiter)\b/giu, " ")
    .replace(/(?:微信|电话|邮箱|联系人)\s*[:：]?/gu, " ");
  const first = bare.split(/[,，、|/;；:：\n·]/u).map((part) => part.trim()).find(Boolean) ?? "";
  if (/内推|猎头|招聘|校招|社招|公司|集团|科技|团队|小组|助手|官方|系统|暂无|未知|待定|负责|人事|[组部]$|经理$|同学$/u.test(first)) return "";
  return /^\p{Script=Han}{2,5}$/u.test(first) || /^[A-Z][a-z'-]+(?: [A-Z][a-z'-]+){0,2}$/u.test(first) ? first : "";
}
