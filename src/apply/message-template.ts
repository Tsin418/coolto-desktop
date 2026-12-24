/** Plain texts put together from what is saved. They claim nothing that is not in there; no model is asked. */
import type { ApplyFacts } from "./apply-facts.js";
import { namingFacts } from "./apply-facts.js";
import { APPLY_WAYS, type ApplyWay, type ApplyWords } from "./apply-types.js";
import { fillNamingRule } from "./naming-rule.js";

export interface ApplyTemplates {
  words: Record<ApplyWay, ApplyWords>;
  /** The name of the attached file, without its ending. */
  attachmentName: string;
  /** Facts the posting asks for in the subject or the file name that the app does not know. */
  missing: string[];
}

export function applyTemplates(facts: ApplyFacts): ApplyTemplates {
  const naming = namingFacts(facts);
  const subject = facts.delivery.mailSubject ? fillNamingRule(facts.delivery.mailSubject, naming) : undefined;
  const file = facts.delivery.attachmentName ? fillNamingRule(facts.delivery.attachmentName, naming) : undefined;
  const plain = [facts.name, facts.job.title].filter(Boolean).join("-");
  const write = facts.job.english ? english : chinese;
  return {
    words: Object.fromEntries(APPLY_WAYS.map((way) => [way, {
      subject: way === "email" ? subject?.text ?? defaultSubject(facts) : "", body: write[way](facts),
    }])) as Record<ApplyWay, ApplyWords>,
    attachmentName: file?.text ?? (subject && !subject.missing.length ? subject.text : plain),
    missing: [...new Set([...subject?.missing ?? [], ...file?.missing ?? []])],
  };
}

function defaultSubject({ job, name }: ApplyFacts): string {
  return job.english ? [`Application for ${job.title}`, name].filter(Boolean).join(" - ")
    : [`应聘${job.title}`, name].filter(Boolean).join("-");
}

type Writer = Record<ApplyWay, (facts: ApplyFacts) => string>;

const chinese: Writer = {
  chat: (facts) => within(100, [
    `您好，${me(facts)}对${theirs(facts)}${facts.job.title}很感兴趣。`, background(facts), overlap(facts),
    "期待和您进一步沟通，谢谢！",
  ]),
  email: (facts) => paragraphs([
    `您好：`, `${me(facts)}应聘${theirs(facts)}${facts.job.title}。${background(facts)}${overlap(facts)}`,
    "简历请见附件，期待有机会与您进一步沟通。", ["祝好", facts.name, contact(facts)].filter(Boolean).join("\n"),
  ]),
  web: (facts) => paragraphs([
    "您好：", `${me(facts)}申请${theirs(facts)}${facts.job.title}。${background(facts)}${overlap(facts)}`,
    "更多经历请见简历，期待有机会进一步沟通。", ["祝好", facts.name].filter(Boolean).join("\n"),
  ]),
  referral: (facts) => paragraphs([
    `你好，我想申请${facts.job.company || "你们公司"}的${facts.job.title}，想请你帮忙内推。`,
    `${background(facts)}${overlap(facts)}`, facts.job.url ? `岗位链接：${facts.job.url}` : "",
    "简历我随后发给你，需要其他信息告诉我就好。麻烦了，谢谢！",
  ]),
  offline: (facts) => paragraphs([
    `您好，${me(facts)}想应聘${theirs(facts)}${facts.job.title}。${background(facts)}${overlap(facts)}`,
    "这是我的简历，希望有机会和您详细聊聊，谢谢！",
  ]),
};

const english: Writer = {
  chat: (facts) => ["Hello,", `${iAm(facts)}I'm interested in the ${facts.job.title} role${at(facts)}.`, past(facts),
    common(facts), "I'd be glad to tell you more. Thank you!"].filter(Boolean).join(" "),
  email: (facts) => paragraphs(["Hello,",
    [`${iAm(facts, true)}I would like to apply for the ${facts.job.title} role${at(facts)}.`, past(facts), common(facts)].filter(Boolean).join(" "),
    "My resume is attached. I look forward to hearing from you.",
    ["Best regards,", facts.name, contact(facts)].filter(Boolean).join("\n")]),
  web: (facts) => paragraphs(["Dear Hiring Team,",
    [`${iAm(facts, true)}I would like to apply for the ${facts.job.title} role${at(facts)}.`, past(facts), common(facts)].filter(Boolean).join(" "),
    "My resume has the details. Thank you for your time.", ["Best regards,", facts.name].filter(Boolean).join("\n")]),
  referral: (facts) => paragraphs([
    `Hi, I'd like to apply for the ${facts.job.title} role${at(facts)}. Would you be willing to refer me?`,
    [past(facts), common(facts)].filter(Boolean).join(" "), facts.job.url ? `Job link: ${facts.job.url}` : "",
    "I'll send you my resume; just tell me what else you need. Thank you!"]),
  offline: (facts) => paragraphs([
    [`Hello, ${iAm(facts)}I'd like to apply for the ${facts.job.title} role${at(facts)}.`, past(facts), common(facts)].filter(Boolean).join(" "),
    "Here is my resume. I'd be glad to talk about it. Thank you!"]),
};

function me({ name }: ApplyFacts): string { return name ? `我是${name}，` : "我"; }
function theirs({ job }: ApplyFacts): string { return job.company ? `${job.company}的` : "贵司的"; }

function background({ latest, school }: ApplyFacts): string {
  if (latest) return `${latest.now ? "目前在" : "曾在"}${latest.organization}担任${latest.role}。`;
  if (!school?.school) return "";
  const major = school.major ? `${school.major}专业` : "";
  return `我来自${school.school}${major}${school.degree && major ? `，${school.degree}` : ""}。`;
}

function overlap({ shared }: ApplyFacts): string {
  return shared.length ? `岗位提到的${/^[a-z]/iu.test(shared[0]!) ? " " : ""}${shared.join("、")}，我的经历里都有。` : "";
}

function iAm({ name }: ApplyFacts, starts = false): string {
  return name ? `${starts ? "My" : "my"} name is ${name} and ` : "";
}
function at({ job }: ApplyFacts): string { return job.company ? ` at ${job.company}` : ""; }

function past({ latest, school }: ApplyFacts): string {
  if (latest) return `${latest.now ? "I currently work" : "I have worked"} as ${latest.role} at ${latest.organization}.`;
  return school?.school ? `I studied ${school.major ? `${school.major} ` : ""}at ${school.school}.` : "";
}

function common({ shared }: ApplyFacts): string {
  return shared.length ? `My experience includes ${shared.join(", ")}, which the role asks for.` : "";
}

function contact({ phone, email }: ApplyFacts): string { return [phone, email].filter(Boolean).join(" | "); }

function paragraphs(parts: readonly string[]): string { return parts.filter(Boolean).join("\n\n"); }

/** Chat apps cut long greetings: the middle parts give way first, the last one before the first. */
function within(limit: number, parts: readonly string[]): string {
  const kept = parts.filter(Boolean);
  while (kept.length > 2 && kept.join("").length > limit) kept.splice(kept.length - 2, 1);
  return kept.join("");
}
