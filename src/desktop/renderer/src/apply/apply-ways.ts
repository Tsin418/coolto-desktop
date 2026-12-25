import type { ApplicationCreateInput, ApplyReferral, ApplyResumeChoice, ApplyWay, JobRepositoryJd } from "../../../shared/types.js";

export const WAY_ORDER: readonly ApplyWay[] = ["web", "chat", "email", "referral", "offline"];

export const WAY_LABELS: Record<ApplyWay, string> = {
  web: "网页申请", chat: "平台沟通", email: "邮件", referral: "内推", offline: "线下或其他",
};

/** What is written for each way. */
export const TEXT_LABELS: Record<ApplyWay, string> = {
  web: "求职信", chat: "打招呼的话", email: "正文", referral: "内推请求", offline: "见面时怎么说",
};

/** Sites where one writes to the recruiter instead of filling in a form. */
const CHAT_SITES = /(?:^|\.)(?:zhipin|liepin|lagou|maimai|zhaopin)\.(?:com|cn)$/u;

/** Words that ask the applicant to write in a chat. A duty that merely names chats or a platform is not one. */
const CHAT_WORDS = new RegExp([
  /立即沟通|继续沟通|(?:私信|私聊|戳)我(?!们)|加我(?:的)?微信|加微信\s*[:：]\s*[-\w]{5,}/u,
  /(?:请|欢迎|直接|有意者?|感兴趣)[^。；;\n负责熟参开维运]{0,8}(?:私信|私聊|打招呼|加微信(?!支付|生态|小程序|公众))/u,
  // The platform's own name at the start of a line is what its pages leave in copied text.
  /(?:^|来自)\s*BOSS\s*直聘/u,
].map((words) => words.source).join("|"), "imu");
/** Words of a posting with a form on the employer's site. */
const FORM_WORDS = /申请职位|网申|投递简历|在线申请|立即申请|官网投递|apply (?:now|online)/iu;

/** A greeting is only offered when something says so: without a link or a clue it is a form whose address is missing. */
export function suggestedWay(jd: Pick<JobRepositoryJd, "sourceUrl" | "delivery"> & { rawText?: string }): ApplyWay {
  const host = hostOf(jd.sourceUrl);
  if (CHAT_SITES.test(host)) return "chat";
  if (jd.delivery.email) return "email";
  const text = jd.rawText ?? "";
  return !host && CHAT_WORDS.test(text) && !FORM_WORDS.test(text) ? "chat" : "web";
}

function hostOf(url: string | null): string {
  try { return url ? new URL(url).hostname : ""; } catch { return ""; }
}

/** The name the tracker keeps for each way. */
export const DELIVERY_METHODS: Record<ApplyWay, ApplicationCreateInput["deliveryMethod"]> = {
  web: "form_fill", chat: "platform_chat", email: "email_fill", referral: "referral", offline: "offline",
};

export function appliedRecord(
  jd: Pick<JobRepositoryJd, "id" | "title" | "company" | "targetRole" | "sourceUrl">,
  way: ApplyWay, resume: ApplyResumeChoice | undefined, now: Date, referral?: ApplyReferral,
): ApplicationCreateInput {
  return {
    jdId: jd.id, companyName: jd.company?.trim() ?? "", roleName: jd.targetRole?.trim() || jd.title,
    ...(resume ? resume.kind === "library" ? { resumeId: resume.id } : { resumeFileId: resume.id } : {}),
    deliveryMethod: DELIVERY_METHODS[way], targetUrl: jd.sourceUrl, appliedAt: now.toISOString(), source: "manual",
    ...referralFields(referral),
  };
}

export function referralFields(referral: ApplyReferral | undefined): Partial<ApplicationCreateInput> {
  return {
    ...(referral?.contact ? { contact: referral.contact } : {}), ...(referral?.code ? { referralCode: referral.code } : {}),
  };
}

/** A record started in the browser takes the resume the apply panel was set to for that job. */
export function withChosenResume(
  initial: Partial<ApplicationCreateInput>, chosen: ApplyResumeChoice | null,
): Partial<ApplicationCreateInput> {
  if (!chosen) return initial;
  const { resumeId: _library, resumeFileId: _file, ...rest } = initial;
  return { ...rest, ...(chosen.kind === "library" ? { resumeId: chosen.id } : { resumeFileId: chosen.id }) };
}

/** Days until the last day to apply; negative once it has passed. */
export function daysLeft(deadline: string, now: Date): number {
  const [year, month, day] = deadline.split("-").map(Number) as [number, number, number];
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((new Date(year, month - 1, day).getTime() - today.getTime()) / 86_400_000);
}
