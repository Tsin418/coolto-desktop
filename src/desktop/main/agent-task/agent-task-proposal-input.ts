import { domainToASCII } from "node:url";

import { expiryAfterFirstRun } from "../../../agent-task/task-expiry.js";
import type { AgentTaskDelegationInput } from "../../shared/types.js";

export const ALLOWED_ACTIONS: ReadonlySet<string> = new Set([
  "browser.read", "browser.control", "browser.write", "browser.download",
  "browser.request_access", "browser.review", "browser.submit", "task.lifecycle",
  "jobs.search", "jobs.evaluate", "resume.read", "jd.read", "jd.write", "experience.read",
  "answers.read", "answers.prepare", "mail.read", "mail.classify",
  "tracker.application.read", "tracker.application.create", "tracker.application.update",
  "tracker.interview.update",
]);

/** Checks what a task may do and puts it into the form that is saved with it. */
export function normalizeTaskInput(input: AgentTaskDelegationInput): AgentTaskDelegationInput {
  const goal = input.goal.trim();
  if (!goal) throw new Error("请写下这个任务要做什么");
  const connectorPolicy = input.connectorPolicy
    ? structuredClone(input.connectorPolicy) : undefined;
  const firstRun = readFirstRun(connectorPolicy);
  const expiresAt = expiryAfterFirstRun(Date.parse(input.expiresAt), firstRun);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    throw new Error("任务的结束时间已经过了，请重新选择");
  }
  if (firstRun !== undefined) connectorPolicy!.autoStartAfter = new Date(firstRun).toISOString();
  const allowedActions = [...new Set([
    ...input.allowedActions.map((value) => value.trim()), "task.lifecycle",
  ])].filter(Boolean).sort();
  if (allowedActions.includes("mail.send")) throw new Error("邮件只能由你自己发送，任务不能代发");
  const invalid = allowedActions.filter((value) => !ALLOWED_ACTIONS.has(value));
  if (invalid.length) throw new Error(`任务不支持这些操作：${invalid.join("、")}`);
  const allowedDomains = expandKnownProviderDomains(normalizeDomains(input.allowedDomains));
  if (allowedActions.some((value) => value.startsWith("browser.")) && !allowedDomains.length) {
    throw new Error("要打开网页的任务，需要先写明能打开哪些网站");
  }
  const result: AgentTaskDelegationInput = {
    ...structuredClone(input), conversationId: input.conversationId.trim(), goal, allowedActions,
    expiresAt: new Date(expiresAt).toISOString(),
    allowedDomains, blockedDomains: normalizeDomains(input.blockedDomains),
    ...(connectorPolicy ? { connectorPolicy } : {}),
  };
  if (allowedActions.includes("browser.submit")) assertResumeFrozen(result);
  if (allowedActions.some((value) => value.startsWith("mail."))) assertMailSource(result);
  if (connectorPolicy?.appSchedule === true) assertScheduleScope(result);
  return result;
}

function readFirstRun(policy: AgentTaskDelegationInput["connectorPolicy"]): number | undefined {
  const value = policy?.autoStartAfter;
  if (value === undefined) return undefined;
  const time = typeof value === "string" ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(time)) throw new Error("第一次运行的时间写法不对");
  return time;
}

function assertResumeFrozen({ assetPolicy, allowedActions }: AgentTaskDelegationInput): void {
  const { resumeId, resumeTitle, resumeContentHash, submissionMode } = assetPolicy;
  if (typeof resumeId !== "string" || !resumeId.trim() ||
      typeof resumeTitle !== "string" || !resumeTitle.trim() ||
      typeof resumeContentHash !== "string" || !/^[0-9a-f]{64}$/u.test(resumeContentHash) ||
      submissionMode !== "confirm_each") {
    throw new Error("准备申请的任务需要先选定一份简历：assetPolicy 要有 resumeId、resumeTitle、" +
      "resumeContentHash 和 submissionMode=confirm_each");
  }
  if (!allowedActions.includes("resume.read")) {
    throw new Error("准备申请的任务需要能读取选定的简历（resume.read）");
  }
}

function assertMailSource(input: AgentTaskDelegationInput): void {
  const { connectorPolicy, allowedActions, allowedDomains } = input;
  const ids = connectorPolicy?.mailConnectionIds;
  const connected = Array.isArray(ids) && ids.length > 0 &&
    ids.every((value) => typeof value === "string" && value.trim());
  const webmail = connectorPolicy?.browserWebmail === true;
  if (!connected && !webmail) throw new Error("请选择内置浏览器或一个已连接的邮箱");
  if (webmail && (!allowedDomains.length ||
      !["browser.read", "browser.control", "browser.write"]
        .every((action) => allowedActions.includes(action)))) {
    throw new Error("用网页邮箱时，需要写明邮箱网站，并允许查看和操作这个网站");
  }
  if (allowedActions.includes("mail.classify") &&
      !allowedActions.includes("tracker.application.read")) {
    throw new Error("识别邮件的任务还需要能读取投递记录（tracker.application.read）");
  }
}

function assertScheduleScope({ connectorPolicy, allowedActions }: AgentTaskDelegationInput): void {
  const directions = connectorPolicy?.scheduleMailDirections;
  const valid = Array.isArray(directions) && directions.length > 0 &&
    directions.every((value) => value === "received" || value === "sent");
  const required = ["mail.read", "mail.classify", "tracker.application.read",
    "tracker.application.update", "tracker.interview.update"];
  if (!valid || !required.every((action) => allowedActions.includes(action))) {
    throw new Error("收件箱检查要选定看收到的还是发出的邮件，并能整理投递和面试的更新");
  }
}

function normalizeDomains(values: string[]): string[] {
  return [...new Set(values.map((value) => {
    const domain = domainToASCII(value.trim().toLowerCase().replace(/^\*\./u, ""));
    // It also covers the sites before it, so "com" alone would open nearly all of them.
    if (!/^(?:[a-z0-9_-]+\.)+[a-z0-9-]+$/u.test(domain)) {
      throw new Error(`「${value}」不像网站地址，请写成 careers.example.com 这样`);
    }
    return domain;
  }))].sort();
}

function expandKnownProviderDomains(domains: string[]): string[] {
  const outlook = [
    "outlook.live.com", "outlook.office.com", "outlook.cloud.microsoft",
    "login.live.com", "login.microsoftonline.com",
  ];
  const netease163 = ["mail.163.com", "hw.mail.163.com"];
  const expanded = [...domains];
  if (domains.some((domain) => outlook.includes(domain))) expanded.push(...outlook);
  if (domains.some((domain) => netease163.includes(domain))) expanded.push(...netease163);
  return [...new Set(expanded)].sort();
}
