import { taskExpiry } from "../agent-task/task-expiry.js";
import type { AgentTaskDelegationInput } from "../desktop/shared/types.js";
import { type BoardProvider, isSourceKey } from "../job-search/boards/board-address.js";
import { boardDomains } from "../job-search/boards/index.js";

export interface ResumeJobLoopInput {
  /** Empty for a task that gets a chat of its own. */
  conversationId: string;
  goal: string;
  resumeId: string;
  resumeTitle: string;
  resumeContentHash: string;
  sources: Array<{
    provider: BoardProvider;
    sourceKey: string;
    company: string;
  }>;
  applicationDomains: string[];
  validDays: number;
}

export interface MailScheduleLoopInput {
  conversationId: string;
  goal: string;
  directions: Array<"received" | "sent">;
  browserWebmail: boolean;
  mailConnectionIds: string[];
  allowedDomains: string[];
  pollIntervalMinutes: number;
  validDays: number;
}

export function resumeJobLoopTemplate(
  input: ResumeJobLoopInput,
): AgentTaskDelegationInput {
  const resumeId = input.resumeId.trim();
  const resumeTitle = input.resumeTitle.trim();
  if (!resumeId || !resumeTitle) throw new Error("请先选一份简历");
  if (!/^[0-9a-f]{64}$/u.test(input.resumeContentHash)) {
    throw new Error("这份简历的内容不完整，请重新保存后再试");
  }
  if (!input.sources.length) throw new Error("请至少填写一家公司的招聘页");
  const sources = input.sources.map((source) => ({
    ...source,
    sourceKey: source.sourceKey.trim(),
    company: source.company.trim(),
  }));
  if (sources.some((source) => !source.sourceKey || !source.company)) {
    throw new Error("请填写每个岗位来源的公司和招聘页网址");
  }
  const unknown = sources.find((source) => !isSourceKey(source.provider, source.sourceKey));
  if (unknown) throw new Error(`${unknown.company} 的招聘页地址无效，请重新填写`);
  const sourceDomains = sources.flatMap((source) => boardDomains(source.provider, source.sourceKey));
  return {
    conversationId: input.conversationId,
    goal: input.goal,
    allowedDomains: [...new Set([...sourceDomains, ...input.applicationDomains])],
    blockedDomains: [],
    allowedActions: [
      "resume.read", "jd.read", "jd.write", "jobs.search", "jobs.evaluate",
      "browser.read", "browser.control", "browser.write", "browser.review",
      "browser.submit", "tracker.application.create",
      "answers.read", "answers.prepare",
    ],
    jobCriteria: {
      loopKind: "resume_job_apply",
      minimumMatch: 80,
      sources,
    },
    assetPolicy: {
      resumeId,
      resumeTitle,
      resumeContentHash: input.resumeContentHash,
      submissionMode: "confirm_each",
    },
    answerPolicy: {
      savedAnswers: "scoped_only",
      subjectiveQuestions: "ask",
      legalDeclarations: "ask",
    },
    connectorPolicy: { loopKind: "resume_job_apply" },
    unattended: true,
    expiresAt: taskExpiry(input.validDays),
  };
}

export function mailScheduleLoopTemplate(
  input: MailScheduleLoopInput,
): AgentTaskDelegationInput {
  if (!input.directions.length) throw new Error("请至少选择收件或发件");
  if (!Number.isInteger(input.pollIntervalMinutes) ||
      input.pollIntervalMinutes < 5 || input.pollIntervalMinutes > 1440) {
    throw new Error("检查间隔要在 5 分钟到 24 小时之间");
  }
  const mailConnectionIds = [...new Set(input.mailConnectionIds
    .map((value) => value.trim()).filter(Boolean))];
  if (!input.browserWebmail && !mailConnectionIds.length) {
    throw new Error("请选择内置浏览器或一个已连接的邮箱");
  }
  if (!input.browserWebmail && input.directions.includes("sent")) {
    throw new Error("看发出的邮件需要用内置浏览器里的网页邮箱");
  }
  if (input.browserWebmail && !input.allowedDomains.length) {
    throw new Error("请选择要在内置浏览器里打开的邮箱");
  }
  return {
    conversationId: input.conversationId,
    goal: input.goal,
    allowedDomains: input.allowedDomains,
    blockedDomains: [],
    allowedActions: [
      ...(input.browserWebmail
        ? ["browser.read", "browser.control", "browser.write"] : []),
      "mail.read", "mail.classify", "tracker.application.read",
      "tracker.application.update", "tracker.interview.update",
    ],
    jobCriteria: { loopKind: "mail_app_schedule" },
    assetPolicy: {},
    answerPolicy: { ambiguousApplication: "ask", incompleteTime: "ask" },
    connectorPolicy: {
      loopKind: "mail_app_schedule",
      appSchedule: true,
      scheduleMailDirections: [...new Set(input.directions)],
      browserWebmail: input.browserWebmail,
      mailConnectionIds,
      pollIntervalMinutes: input.pollIntervalMinutes,
    },
    unattended: true,
    expiresAt: taskExpiry(input.validDays),
  };
}
