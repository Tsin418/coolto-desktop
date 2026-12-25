import { createHash } from "node:crypto";

import { resolveInstant, wallTimeOf } from "../../tracker/zoned-instant.js";
import type { MailTextLanguage } from "../calendar-invite.js";
import type { MailHead } from "../imap/imap-inbox-adapter.js";
import type { InboxMessagePayloadV1 } from "../inbox-signal-types.js";
import { companyFinder, comparable, companyNames } from "../mail-company.js";
import { mailAsText } from "../mail-file-text.js";
import { mailSegments } from "../mail-segments.js";
import { looksLikeBulkMail } from "../mail-security.js";
import { plainTimeText } from "../mail-times.js";
import { AI_INTERVIEW } from "../notice-kind.js";
import { readNotice } from "../notice-reading.js";
import { readSlotOffer } from "../notice-slots.js";
import { clearlyUnrelated } from "../unrelated-mail.js";

export type MailNoticeKind = "interview" | "changed" | "canceled" | "test" | "offer" | "rejected";

/** What a mail of the mailbox seems to say, to show in one line until the user has checked it. */
export interface MailNotice {
  kind: MailNoticeKind;
  /** The words tell what it is about, but not all that could be saved. */
  unclear: boolean;
  companyName: string;
  roleName: string;
  /** When it takes place; for a test without a fixed time, until when it can be taken. */
  at: string | null;
  due: boolean;
  /** Days a cancellation names, or the old day of a moved interview. */
  days: string[];
  round?: number;
  /** The user is asked to choose a time, which the check of the text lays out. */
  choose?: boolean;
}
export interface NoticeClock { now: number; deviceZone: string; language: MailTextLanguage }

const LONGEST = 6_000;
/** Recruiting systems write for many employers, often with a way to unsubscribe and a plain subject. */
const RECRUITER = /招聘|校招|社招|人力资源|猎头|\b(?:talent|careers?|recruit\w*|hiring|hr|jobs?|campus|greenhouse|lever|ashby\w*|workday|myworkday\w*|icims|smartrecruiters|mokahr|beisen|hotjob|zhiye|zhaopin|liepin|nowcoder|dayee)\b/iu;
const SUBJECT = /面试|笔试|测评|录用|录取|(?:\p{Script=Han}.*offer|offer.*\p{Script=Han})|\binterview\b|\bassessment\b|\bcoding (?:test|challenge)\b|\b(?:job|your|employment) offer\b|\boffer (?:letter|of employment)\b/iu;
/** Lessons, talks and news about interviews. */
const ADVICE = /面经|题库|真题|题解|攻略|技巧|指南|辅导|课程|训练营|直播|讲座|宣讲|双选会|招聘会|培训|模拟面试|干货|精选|推荐|订阅|\b(?:webinar|tips|prep(?:are|aration)?|how to|guide|course|newsletter|mock)\b/iu;
/** Refusals and cancellations are written about loans and orders too; these words are about work. */
const WORK = /面试|初试|复试|笔试|应聘|求职|投递|简历|候选人|招聘|校招|秋招|春招|实习|岗位|职位|入职|录用|录取|\b(?:interview\w*|candidates?|recruit\w*|hiring|resume|position|role|jobs?|careers?|internship)\b/iu;

/** Whether the rest of a mail is worth fetching, by its sender and subject. */
export function worthReading(head: MailHead, companies: readonly string[]): boolean {
  return RECRUITER.test(head.sender) || !clearlyUnrelated(
    { direction: "received", sender: head.sender, subject: head.subject, bodyText: head.bulk ? "unsubscribe" : "" }, companies);
}

/** The text a mail is checked with, or null when it tells no news about an application. */
export function noticeText(mail: InboxMessagePayloadV1, companies: readonly string[], clock: NoticeClock): string | null {
  if (clearlyUnrelated(mail, companies)) return null;
  const tells = SUBJECT.test(mail.subject) && !ADVICE.test(mail.subject);
  const bulk = looksLikeBulkMail(mail.bodyText);
  const about = `${mail.sender}\n${mail.subject}\n${mail.bodyText}`;
  const known = companies.some(companyFinder([about]));
  if (bulk && !tells && !known || !known && !WORK.test(about)) return null;
  // The way to unsubscribe under an invitation does not make it an advertisement.
  const body = bulk ? mail.bodyText.split("\n").filter((line) => !looksLikeBulkMail(line)).join("\n") : mail.bodyText;
  const text = newestPart(mailAsText({
    from: mail.sender, subject: mail.subject, date: mail.sentDate ?? new Date(mail.receivedAt).toUTCString(), body,
  }, clock), tells, clock);
  const notice = readMailNotice(text, clock);
  if (!notice) return null;
  return notice.unclear && (bulk && !known || !tells && !notice.choose) ? null : text;
}

/** Reads a text `noticeText` returned. Null for news that asks for nothing, and for what is over. */
export function readMailNotice(text: string, clock: NoticeClock): MailNotice | null {
  const { update, names, about } = readNotice(text, clock);
  const base = {
    unclear: false, companyName: names.companyName ?? "", roleName: names.roleName ?? "", at: null, due: false,
    days: update?.change === "interview_changed" ? about.move?.from.days ?? [] : about.days,
    ...about.roundNumber ? { round: about.roundNumber } : {},
  };
  // "You passed the screening, pick a time for the interview" is an invitation without a time.
  if (!update || update.change === "screening" && !update.deadline) {
    // Times to choose from, or a page to book one on, are news also under a plain subject.
    if (!update && readSlotOffer(text, clock)) {
      return { ...base, kind: about.test ? "test" : "interview", unclear: true, choose: true };
    }
    const subject = /^(?:主题|Subject)[:：] ?(.*)$/mu.exec(text)?.[1] ?? "";
    if (!SUBJECT.test(subject)) return null;
    return { ...base, kind: kindOfSubject(subject), unclear: true };
  }
  const instant = (value: string, zone?: string): number =>
    resolveInstant(/T/u.test(value) ? value : `${value}T23:59`, zone ?? clock.deviceZone);
  const { interview, deadline } = update;
  const starts = interview?.startsAt ? instant(interview.startsAt, interview.timezone) : null;
  const ends = deadline ? instant(deadline.dueAt, deadline.timezone) : null;
  // An interview that began a while ago is no news any more.
  if (starts !== null && starts < clock.now - 3 * 3_600_000 || ends !== null && ends < clock.now) return null;
  const time = starts ?? ends;
  const at = time === null ? null : new Date(time).toISOString();
  switch (update.change) {
    case "interview_invited": return { ...base, kind: interview?.interviewType === "assessment" ? "test" : "interview", at };
    case "interview_changed": return { ...base, kind: "changed", at };
    case "interview_canceled": return { ...base, kind: "canceled" };
    case "screening": return { ...base, kind: AI_INTERVIEW.test(text) ? "interview" : "test", at, due: true };
    case "offer": return { ...base, kind: "offer", at, due: at !== null };
    case "rejected": return { ...base, kind: "rejected" };
    default: return null;
  }
}

/** "面试取消" must not look like an invitation only because its text was not clear. */
function kindOfSubject(subject: string): MailNoticeKind {
  if (!/面试|interview/iu.test(subject)) return /笔试|测评|assessment|coding/iu.test(subject) ? "test" : "offer";
  if (/取消|cancel/iu.test(subject)) return "canceled";
  return /改期|变更|更改|调整|改到|resched|\bchange/iu.test(subject) ? "changed" : "interview";
}

/** Without the mails it answers, which make a text too long to be read. */
function newestPart(text: string, tells: boolean, clock: NoticeClock): string {
  if (text.length <= LONGEST) return text;
  const plain = plainTimeText(text);
  const today = wallTimeOf(new Date(clock.now).toISOString(), clock.deviceZone).slice(0, 10);
  const lines = plain.slice(0, mailSegments(plain, today)[0]?.end).trimEnd().split("\n").length;
  const newest = text.split("\n").slice(0, lines).join("\n");
  // The news stands above the small print of the employer.
  if (newest.length <= LONGEST || !tells) return newest;
  const end = newest.lastIndexOf("\n", LONGEST);
  // Some systems write the whole mail in one line.
  return newest.slice(0, end > LONGEST / 2 ? end : LONGEST).trimEnd();
}

/** The same mail in two mailboxes, or listed again under another number. */
export function mailKey(mail: Pick<InboxMessagePayloadV1, "internetMessageId" | "sender" | "subject" | "receivedAt">): string {
  return digest(mail.internetMessageId ?? `${mail.sender}\n${mail.subject}\n${mail.receivedAt}`);
}

/**
 * What tells the same news in two mails: `own` is remembered, and any of `same` means it was there
 * before. Null when a mail does not tell enough to know.
 */
export function newsKeys(notice: MailNotice): { own: string[]; same: string[] } | null {
  const { at, due, unclear } = notice;
  const company = shortName(notice.companyName);
  const role = comparable(notice.roleName);
  if (unclear || !company || !at && (!role || ["interview", "changed", "test"].includes(notice.kind))) return null;
  const kind = notice.kind === "changed" ? "interview" : notice.kind;
  const key = (...parts: string[]): string => digest([kind, company, ...parts].join("\n"));
  if (!at) return { own: [key(role)], same: [key(role)] };
  // Of a talk its time tells enough; the role is often left out in one of the mails.
  if (!due) return { own: [key(at)], same: [key(at)] };
  // An employer gives all who applied the same last day, also somebody who applied for two jobs.
  return role ? { own: [key(at, role), key(at, "*")], same: [key(at, role), key(at)] }
    : { own: [key(at)], same: [key(at), key(at, "*")] };
}

/** Whether a later mail makes an earlier one pointless: the interview was moved, or will not take place. */
export function replaces(later: MailNotice, earlier: MailNotice, clock: NoticeClock): boolean {
  if (later.unclear || later.kind !== "changed" && later.kind !== "canceled") return false;
  if (!["interview", "changed"].includes(earlier.kind) || earlier.due || !shortName(later.companyName) ||
      shortName(later.companyName) !== shortName(earlier.companyName)) return false;
  if (later.roleName && earlier.roleName && comparable(later.roleName) !== comparable(earlier.roleName)) return false;
  // "Put off by an hour" needs the interview it counts from, and a changed "二面" is not the "一面" before it.
  if (later.kind === "changed" && !later.at || later.round && earlier.round && later.round !== earlier.round) return false;
  const day = earlier.at ? wallTimeOf(earlier.at, clock.deviceZone).slice(0, 10) : null;
  return !day || later.days.length === 0 || later.days.includes(day);
}

function shortName(companyName: string): string {
  return companyName ? comparable(companyNames(companyName).at(-1) ?? companyName) : "";
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}
