import type { DelegationGrantV1 } from "../../../agent-task/grant-types.js";
import { isRetiredLoop } from "../../../agent-task/retired-loops.js";
import type { AgentTaskV1 } from "../../../agent-task/task-types.js";
import type { AgentTaskDelegationInput } from "../../shared/types/agent-tasks.js";
import { ALLOWED_ACTIONS } from "./agent-task-proposal-input.js";

const HOUR = 3_600_000;
const MAX_VALIDITY = 90 * 24 * HOUR;

export interface RetryResume {
  title: string;
  contentHash: string;
  status: string;
  qualityStatus: string;
}

/**
 * The scope the user approved before, offered again for a new confirmation. A finished
 * task is never reopened: the retry is a new task with its own grant.
 */
export function agentTaskRetryInput(value: {
  task: Pick<AgentTaskV1, "conversationId" | "goal">;
  grant: DelegationGrantV1;
  now: number;
  /** The frozen resume as it is stored now; required when the grant names one. */
  resume?: RetryResume | undefined;
}): AgentTaskDelegationInput {
  const { task, grant, now, resume } = value;
  if (isRetiredLoop(grant)) throw new Error("这类任务已停用，不能重新开始；以前的结果还能查看。");
  const validity = Date.parse(grant.expiresAt) - Date.parse(grant.validFrom);
  const connectorPolicy = structuredClone(grant.connectorPolicy ?? {});
  const startAt = connectorPolicy.autoStartAfter;
  if (typeof startAt === "string" && !(Date.parse(startAt) > now)) {
    delete connectorPolicy.autoStartAfter;
  }
  const assetPolicy = structuredClone(grant.assetPolicy);
  if (typeof assetPolicy.resumeId === "string") {
    if (!resume || resume.status !== "active" || resume.qualityStatus !== "passed") {
      throw new Error("这个任务用的简历已删除、归档或未达标，请换一份简历重新创建任务");
    }
    assetPolicy.resumeTitle = resume.title;
    assetPolicy.resumeContentHash = resume.contentHash;
  }
  return {
    conversationId: task.conversationId,
    goal: task.goal,
    allowedDomains: [...grant.allowedDomains],
    blockedDomains: [...grant.blockedDomains],
    // An older version could also allow what the app no longer does.
    allowedActions: grant.allowedActions.filter((action) => ALLOWED_ACTIONS.has(action)),
    jobCriteria: structuredClone(grant.jobCriteria),
    assetPolicy,
    answerPolicy: structuredClone(grant.answerPolicy),
    connectorPolicy,
    unattended: grant.unattended,
    expiresAt: new Date(now + Math.min(Math.max(validity || 0, HOUR), MAX_VALIDITY)).toISOString(),
  };
}
