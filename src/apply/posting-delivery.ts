/**
 * How a posting wants to be answered: the address, the wording of the subject and of the file
 * name, and the last day. Read by rules on this computer; what is not said clearly stays empty.
 */
import { readShortLine } from "../jd/posting-short-line.js";
import { plainTimeText, readMailTimes } from "../inbox-signals/mail-times.js";
import { factsOf, namesPay, withoutFacts } from "../jd/posting-vocabulary.js";
import type { PostingDelivery } from "./apply-types.js";
import { isNamingRule, namingRuleParts } from "./naming-rule.js";

const EMAIL = /(?<![\w.+-])[a-z0-9][a-z0-9._%+-]{0,63}@(?:[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?\.)+[a-z]{2,24}(?![\w-])/giu;
const FOR_RESUMES = /简历|履历|投递|应聘|求职|报名|申请|发送?至|发到|招聘|\b(?:resumes?|cvs?|apply|applications?|send|careers?|jobs?|recruit\w*|hr|talent)\b/iu;
const NOT_FOR_RESUMES = /投诉|举报|隐私|客服|售后|商务合作|媒体|\b(?:privacy|complaints?|support|press|legal|no-?reply|unsubscribe|accommodations?)\b/iu;
const APPLY_BY = /投递|报名|申请|网申|简历|招聘|应聘|岗位|职位|截止|有效期|\b(?:apply|applications?|deadline|clos(?:es|ing)|valid until|expires?)\b/iu;
const APPLY_ENDS = /(?:投递|报名|申请|网申|简历|招聘|应聘|岗位|职位|apply|application)[^\n]{0,12}(?:截止|截至|有效期|至|到|deadline|by|clos)|截止(?:日期|时间)?[\s:]*$|\b(?:deadline|closing date)\b/iu;
const NOT_THE_END = /入职|到岗|毕业|出生|开学|上线|成立|开始|实习期|笔试|面试|宣讲/u;

export function readPostingDelivery(rawText: string, day: string, title = ""): PostingDelivery {
  const text = rawText.normalize("NFKC");
  return {
    email: mainEmail(text), ...namingRules(text, title), deadline: deadlineOf(text, day),
  };
}

/** Every address in the posting, as written there; a mail is only ever addressed to one of these. */
export function emailsInPosting(rawText: string): string[] {
  const found = rawText.normalize("NFKC").match(EMAIL) ?? [];
  const seen = new Set<string>();
  return found.filter((email) => !seen.has(email.toLowerCase()) && seen.add(email.toLowerCase()));
}

/** What the job pays, in the words of the posting. */
export function payInPosting(rawText: string): string | null {
  for (const line of rawText.normalize("NFKC").replace(/[^\S\n]{2,}/gu, " ").split("\n").slice(0, 400)) {
    const labelled = /薪|待遇|工资|\b(?:pay|salary|compensation)\b/iu.test(line);
    // Beside a role even "45K" and "2-3万" are pay.
    const short = readShortLine(line)?.pay;
    if (!short && (!namesPay(line) || (!labelled && line.length > 60))) continue;
    const pay = (namesPay(line) ? factsOf(line).find(namesPay) : short)?.replace(/^(?:月薪|年薪|薪资|薪酬)\s*[:：]?\s*/u, "").trim();
    if (pay && (labelled || short || /k|薪|面议|月|年|天|时|[$£€]/iu.test(pay) || !withoutFacts(line))) return pay;
  }
  return null;
}

function mainEmail(text: string): string | null {
  const lines = text.split(/\r?\n/u);
  let best: { email: string; score: number } | undefined;
  lines.forEach((line, index) => {
    for (const match of line.matchAll(EMAIL)) {
      const near = `${lines[index - 1] ?? ""} ${line.slice(0, match.index + match[0].length)}`;
      if (NOT_FOR_RESUMES.test(match[0]) || NOT_FOR_RESUMES.test(line.slice(Math.max(0, match.index - 30), match.index))) continue;
      const score = Number(FOR_RESUMES.test(near)) * 2 + Number(FOR_RESUMES.test(match[0]));
      if (!best || score > best.score) best = { email: match[0], score };
    }
  });
  return best?.email ?? null;
}

/** "截止日期（北京时间）：…" and "报名时间：即日起至…". */
const ENDS_AT = /(?:截止|deadline|clos(?:es|ing))[^\n]{0,16}$|(?:报名|投递|网申|招聘|申请)[^\n]{0,30}(?:至|到|[-—–~])\s*$/iu;

const MAIL = "(?:邮件|邮箱)(?:的)?(?:标题|主题|名称|命名)|(?<!职位|岗位|文章)(?:标题|主题)(?=\\s*(?:格式|请|统一|注明|写|命名|:|为))|e?-?mail\\s+(?:subject|title)|subject(?:\\s+line)?";
const FILE = "(?:简历|附件|作品集|文件)(?:的)?(?:附件|文件)?\\s*\\(?\\s*(?:的|请|统一|需要?|须|务必|均)*(?:名称|命名|名字|文件名|标题|名)|(?:resume|cv|attachment|file)\\s*(?:file\\s*)?(?:name|title)|name\\s+(?:your|the)\\s+(?:resume|cv|attachment|file)";
const AND = "\\s*(?:和|及|与|、|/|以及|&|and)\\s*";
const BOTH = new RegExp(`(?:${MAIL}|邮件)${AND}(?:${FILE}|简历|附件)|(?:${FILE}|简历|附件)${AND}(?:${MAIL})`, "iu");
const LINK = "(?:的|中|里|内)?(?:格式|规则|规范|要求|方式|统一|均|都|请|需要?|须|务必|应(?!聘)|按照?|注明|写明|标明|写清|填写|命名|写|改|为|成|以|用|如下|是|line|should be|must be|format|as|is|with|[\\s:,])*";
const NAMED_AFTER = new RegExp(`(?:以|用|按照?)\\s*(.{2,60}?)\\s*(?:的)?(?:格式|方式|形式)?\\s*(?:作为|为|来|进行)?\\s*(?:(邮件)?(?:标题|主题)|(命名|文件名|简历名))`, "u");

function namingRules(text: string, title: string): Pick<PostingDelivery, "mailSubject" | "attachmentName"> {
  const rules: { mailSubject: string | null; attachmentName: string | null } = { mailSubject: null, attachmentName: null };
  for (const line of text.split(/[\r\n。;!]+/u)) {
    if (line.length > 400) continue;
    const both = after(line, BOTH.source, title);
    const mail = both ?? after(line, MAIL, title) ?? wrapped(line, "mail", title) ?? quotedSubject(line);
    // "邮件标题以…命名" names the mail only.
    const file = both ?? after(line, FILE, title) ?? (mail ? null : wrapped(line, "file", title));
    rules.mailSubject ??= mail;
    rules.attachmentName ??= file?.replace(/\.(?:pdf|docx?)$/iu, "") ?? null;
  }
  if (/(?:标题|主题)\s*(?:同|与)\s*(?:简历|附件)/u.test(text)) rules.mailSubject ??= rules.attachmentName;
  return rules;
}

/** "邮件标题：姓名-学校-岗位", or "简历请命名为…". */
function after(line: string, label: string, title: string): string | null {
  const match = new RegExp(`(?:${label})${LINK}(.+)$`, "iu").exec(line);
  return match ? rule(match[1]!, title) : null;
}

const QUOTED_AS = /["“](.{2,60}?)["”]\s+as\s+(?:the\s+|your\s+)?(?:e-?mail\s+)?(?:(subject)|file\s*name)/iu;

/** "以“姓名+岗位”为邮件标题", "以姓名-岗位命名", or 'use "Name - Position" as the subject'. */
function wrapped(line: string, kind: "mail" | "file", title: string): string | null {
  const english = QUOTED_AS.exec(line);
  if (english) return (kind === "mail") === Boolean(english[2]) ? rule(english[1]!, title) : null;
  const match = NAMED_AFTER.exec(line);
  if (!match || (kind === "mail") === Boolean(match[3])) return null;
  return rule(match[1]!, title);
}

// An apostrophe before a letter ("Women's") does not close a single-quoted subject.
const IN_QUOTES = `(?:"([^"]{3,80})"|“([^“”]{3,80})”|‘((?:[^‘’]|’(?=\\p{L})){3,80})’|'((?:[^']|'(?=\\p{L})){3,80})')`;
const ASKED_SUBJECT = new RegExp(`\\b(?:with|us(?:e|ing))\\s+(?:(?:the|this|a|our)\\s+)?(?:e-?mail\\s+)?subject(?:\\s+line)?(?:\\s+of)?\\s*:?\\s*${IN_QUOTES}`, "iu");
const PUT_IN_SUBJECT = new RegExp(`${IN_QUOTES}\\s+in\\s+(?:the|your)\\s+(?:e-?mail\\s+)?subject\\b`, "iu");
const ABOUT_WRITING = /\b(?:e-?mails?|write|apply(?:ing)?|applications?|resumes?|cvs?|send|submit)\b/iu;

/** 'Write with the subject "Product Lead application - your name"': the quoted words are the subject. */
function quotedSubject(line: string): string | null {
  const asked = ASKED_SUBJECT.exec(line);
  const match = asked ?? PUT_IN_SUBJECT.exec(line);
  // "For accommodation requests, use the subject …" is no application.
  if (!match || NOT_FOR_RESUMES.test(line.replace(match[0], " "))) return null;
  const subject = match.slice(1).find((value) => value !== undefined)!.trim();
  const parts = namingRuleParts(subject);
  // "We work with the subject "matter" experts" asks for no mail at all.
  if (!parts.some((part) => part.field) && !ABOUT_WRITING.test(line.replace(subject, " "))) return null;
  // The second wording is looser, so it has to ask for the name.
  if (!asked && !parts.some((part) => part.field === "name")) return null;
  // "the Designer role" is wording of the subject; filling it in would write the job title into it.
  const alone = parts.every((part, index) => !part.field ||
    !/[\p{L}\p{N}] *$/u.test(parts[index - 1]?.text ?? "") && !/^ *[\p{L}\p{N}]/u.test(parts[index + 1]?.text ?? ""));
  return alone ? subject : null;
}

const QUOTES: Record<string, string> = { "“": "”", "\"": "\"", "「": "」", "【": "】", "[": "]", "《": "》", "'": "'", "‘": "’" };

function rule(value: string, title: string): string | null {
  const start = value.trim();
  const close = QUOTES[start[0] ?? ""];
  const end = close ? start.indexOf(close, 1) : -1;
  const open = start.split(/[,)]\s*(?=[^,]{0,30}(?:发|投|请|谢|我们|否则|以便)|[^,:]{1,10}:)|[\s,(](?:例|如|示例|比如|e\.g)/iu)[0]!;
  const quoted = end > 1 ? start.slice(1, end) : "";
  // "【应聘岗位】姓名-学校" goes on after its brackets.
  const goesOn = quoted && /[【[]/u.test(start[0]!) && namingRuleParts(open.slice(end + 1)).some(({ field }) => field);
  return (goesOn ? [open] : [quoted, open]).map(trimmed)
    .find((text) => text.length >= 2 && text.length <= 80 && isNamingRule(text, title)) ?? null;
}

/** Without the signs around it, but with the end of a bracket that opens in it. */
function trimmed(value: string): string {
  const text = value.replace(/^[\s:\-—_+]+|[\s,、.:"”」)]+$/gu, "").trim();
  return text.endsWith("]") && !text.includes("[") ? text.slice(0, -1).trim() : text;
}

/** Looking for dates is slow, so only the lines that can name the last day are read for them. */
function deadlineOf(text: string, day: string): string | null {
  const plain = plainTimeText(text.slice(0, 50_000)).replace(/[^\S\n]{2,}/gu, " ").split("\n")
    .filter((line) => /\d/u.test(line) && APPLY_BY.test(line)).join("\n").slice(0, 20_000);
  const days = readMailTimes(plain, day).flatMap((time) => {
    const lineStart = plain.lastIndexOf("\n", time.index) + 1;
    const lineEnd = plain.indexOf("\n", time.end);
    const start = Math.max(lineStart, time.index - 60);
    const line = plain.slice(start, Math.min(lineEnd < 0 ? plain.length : lineEnd, time.end + 20));
    const named = time.deadline || ENDS_AT.test(plain.slice(lineStart, time.index));
    // "面向应届毕业生，网申截止：…" is about applying, although the line names graduation too.
    const words = line.slice(0, time.index - start).split(/[,，。;；(（]/u).at(-1)!;
    const about = APPLY_ENDS.test(words) ? words : line;
    return named && time.days[0] && APPLY_BY.test(line) && !NOT_THE_END.test(about) ? [time.days[0]] : [];
  });
  return days[0] ?? null;
}
