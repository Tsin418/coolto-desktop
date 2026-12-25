/** How people write where an application stands and how it was sent. */
import type { InterviewType } from "../child-types.js";
import { APPLICATION_DELIVERY_METHODS, DELIVERY_METHOD_LABELS, type ApplicationDeliveryMethod } from "../delivery-method.js";
import type { ApplicationStatus } from "../types.js";

export interface SheetStatus {
  status: ApplicationStatus;
  /** A saved job that was never sent is no application. */
  notApplied?: true;
  /** The word says more than the status does, so it is kept as written. */
  detail?: true;
  /** The user gave it up; no status says that. */
  withdrawn?: true;
}

const EXACT: Record<string, ApplicationStatus> = {
  已投递: "applied", 已投: "applied", 投递: "applied", 已申请: "applied", applied: "applied",
  筛选沟通: "screening", 筛选: "screening", 筛选中: "screening", screening: "screening",
  面试: "interviewing", 面试中: "interviewing", interview: "interviewing", interviews: "interviewing", interviewing: "interviewing",
  offer: "offer", 已拒绝: "rejected", rejected: "rejected", 无回应: "no_response", "no response": "no_response",
};

type Meaning = ApplicationStatus | "not_applied" | "withdrawn" | "unclear";

/** In this order: "一面挂" is a refusal and "等二面" an interview. */
const PATTERNS: ReadonlyArray<readonly [RegExp, Meaning]> = [
  [/(拒|放弃|declin).{0,4}offer|offer.{0,4}(拒|放弃|declin)/u, "offer"],
  // Taken back, broken off or run out: who did it is not said.
  [/offer.{0,4}(撤|取消|毁|过期|失效|rescind|expired)|(撤回|撤销|取消|毁).{0,2}offer|取消.{0,2}面试|面试.{0,3}取消|没去面|缺席/u, "unclear"],
  [/(等(?!到|来)|待|盼|还没|尚未|waiting|awaiting)[^,,。;;]{0,6}offer|offer.{0,2}(还没|未发|没发|审批)/u, "interviewing"],
  [/(没|未|无)(有|拿到|收到|获得)?offer|(?<![a-z])no offer/u, "rejected"],
  [/撤了|撤回|撤销|已撤|撤掉|放弃|不去了|不投了|不面了|主动退出|withdr[ae]w/u, "withdrawn"],
  [/挂|被拒|已拒|拒信|拒绝|拒了|淘汰|感谢信|未通过|没通过|没过|不通过|不合适|不匹配|凉|reject|declin|unsuccessful|fail/u, "rejected"],
  [/offer|(?<![a-z])(oc|hired)(?![a-z])|录用|录取|意向书|签约|已签|三方|待入职|已入职|谈薪/u, "offer"],
  [/未投|待投|没投|还没有投|尚未投|准备投|想投|暂不投|先不投|不打算投|^不投$|收藏|感兴趣|观望|wishlist|to apply|not applied|interested/u, "not_applied"],
  [/无回应|没回应|没消息|无消息|没回复|无回复|没下文|石沉大海|已读不回|ghost|no response|no reply/u, "no_response"],
  [/面(?!议)|interview|(?<![a-z])onsite(?![a-z])|phone screen/u, "interviewing"],
  // A written test is no interview yet: many employers send one to everybody.
  [/笔试|测评|机试|机考|在线编程|assessment|online test|coding test|(?<![a-z])oa(?![a-z])/u, "screening"],
  [/筛|评估|评审|流程中|处理中|进行中|池|已查看|被查看|已读|沟通|screen|review|in progress|pending/u, "screening"],
  [/投|申请|appl|submit/u, "applied"],
];

export function sheetStatus(text: string): SheetStatus | undefined {
  const value = text.normalize("NFKC").trim().toLowerCase();
  if (!value) return undefined;
  const exact = EXACT[value];
  if (exact) return { status: exact };
  const found = PATTERNS.find(([pattern]) => pattern.test(value))?.[1];
  if (!found || found === "unclear") return undefined;
  if (found === "not_applied") return { status: "applied", notApplied: true };
  if (found === "withdrawn") return { status: "rejected", detail: true, withdrawn: true };
  return { status: found, detail: true };
}

export function interviewKind(statusText: string): { type: InterviewType; round: number } {
  const value = statusText.normalize("NFKC").toLowerCase();
  const type: InterviewType = /笔试|测评|机试|assessment|(?<![a-z])oa(?![a-z])/u.test(value) ? "assessment"
    : /hr/u.test(value) ? "hr" : /群面|group/u.test(value) ? "group" : /ai/u.test(value) && /面|interview/u.test(value) ? "ai" : "other";
  const digit = /([一二三四五123456])\s*面/u.exec(value)?.[1];
  const round = digit ? "一二三四五".indexOf(digit) + 1 || Number(digit) : 1;
  return { type, round: round || 1 };
}

const METHOD_WORDS: Record<string, ApplicationDeliveryMethod> = {
  "web form": "form_fill", "chat on the job site": "platform_chat", email: "email_fill", referral: "referral",
  headhunter: "headhunter", "in person": "offline", "not noted": "manual", "other method": "other",
};
const METHOD_PATTERNS: ReadonlyArray<readonly [RegExp, ApplicationDeliveryMethod]> = [
  [/内推|referr/u, "referral"],
  [/猎头|headhunt|recruiter/u, "headhunter"],
  [/邮件|邮箱|e-?mail/u, "email_fill"],
  [/boss|直聘|猎聘|脉脉|拉勾|实习僧|沟通|linkedin|领英/u, "platform_chat"],
  [/官网|网申|网页|网站|牛客|智联|前程无忧|51job|indeed|portal|website|online|career/u, "form_fill"],
  [/线下|招聘会|宣讲|双选会|现场|offline|fair/u, "offline"],
];

export function sheetMethod(text: string): ApplicationDeliveryMethod | undefined {
  const value = text.normalize("NFKC").trim().toLowerCase();
  if (!value) return undefined;
  const exact = APPLICATION_DELIVERY_METHODS.find((key) => DELIVERY_METHOD_LABELS[key] === value) ?? METHOD_WORDS[value];
  return exact ?? METHOD_PATTERNS.find(([pattern]) => pattern.test(value))?.[1];
}
