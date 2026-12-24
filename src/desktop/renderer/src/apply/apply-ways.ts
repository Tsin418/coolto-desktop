import type { ApplicationCreateInput, ApplyResumeChoice, ApplyWay, JobRepositoryJd } from "../../../shared/types.js";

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

export function suggestedWay(jd: Pick<JobRepositoryJd, "sourceUrl" | "delivery">): ApplyWay {
  const host = hostOf(jd.sourceUrl);
  if (CHAT_SITES.test(host)) return "chat";
  if (jd.delivery.email) return "email";
  return host ? "web" : "chat";
}

function hostOf(url: string | null): string {
  try { return url ? new URL(url).hostname : ""; } catch { return ""; }
}

/**
 * The tracker only knows forms and mails by name so far. Its own names for the others are
 * `platform_chat`, `referral` and `offline`; a test asks for them as soon as it has them.
 */
export const DELIVERY_METHODS: Record<ApplyWay, ApplicationCreateInput["deliveryMethod"]> = {
  web: "form_fill", chat: "other", email: "email_fill", referral: "other", offline: "other",
};

export function appliedRecord(
  jd: Pick<JobRepositoryJd, "id" | "title" | "company" | "targetRole" | "sourceUrl">,
  way: ApplyWay, resume: ApplyResumeChoice | undefined, now: Date,
): ApplicationCreateInput {
  return {
    jdId: jd.id, companyName: jd.company?.trim() ?? "", roleName: jd.targetRole?.trim() || jd.title,
    ...(resume ? resume.kind === "library" ? { resumeId: resume.id } : { resumeFileId: resume.id } : {}),
    deliveryMethod: DELIVERY_METHODS[way], targetUrl: jd.sourceUrl, appliedAt: now.toISOString(), source: "manual",
  };
}

/** Days until the last day to apply; negative once it has passed. */
export function daysLeft(deadline: string, now: Date): number {
  const [year, month, day] = deadline.split("-").map(Number) as [number, number, number];
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((new Date(year, month - 1, day).getTime() - today.getTime()) / 86_400_000);
}
