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

export function suggestedWay(jd: Pick<JobRepositoryJd, "sourceUrl" | "delivery">): ApplyWay {
  const host = hostOf(jd.sourceUrl);
  if (CHAT_SITES.test(host)) return "chat";
  if (jd.delivery.email) return "email";
  return host ? "web" : "chat";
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
