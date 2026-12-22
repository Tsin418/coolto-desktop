import type { IpcMain } from "electron";

import type { HeldSubmissionDecision } from "../../shared/types/agent-submissions.js";
import type { UserServices } from "../user-services.js";
import { deleteAgentTask } from "./agent-task-deletion.js";
import { agentTaskRetryInput } from "./agent-task-retry.js";
import { SubmissionUserResolution } from "./submission-user-resolution.js";

export const AGENT_TASK_CONTROL_IPC_CHANNELS = [
  "agent-tasks:delete", "agent-tasks:prepare-retry", "agent-tasks:start-over",
  "agent-tasks:submission-receipt", "agent-tasks:held-submissions",
  "agent-tasks:resolve-submission",
] as const;

/** What the user can always do with a task or a held submission, whatever the Agent did. */
export function registerAgentTaskControlIpc(
  ipcMain: IpcMain,
  services: () => Promise<UserServices>,
): void {
  ipcMain.handle("agent-tasks:delete", async (_event, value: unknown) => {
    const current = await services();
    await deleteAgentTask(current.agentHarness, current.agentTasks, id(value));
  });
  ipcMain.handle("agent-tasks:prepare-retry", async (_event, value: unknown) => {
    const current = await services();
    const task = await current.agentHarness.tasks.get(id(value));
    const { grant } = await current.agentHarness.grants.getActive(task.id);
    if (!grant) throw new Error("这个任务没有授权记录，不能重新开始，请在对话里重新创建");
    const resumeId = grant.assetPolicy.resumeId;
    const resume = typeof resumeId === "string"
      ? await current.resumes.getResume(resumeId).catch(() => undefined) : undefined;
    // The task's chat may be gone; a new one then carries the retry.
    const conversationId = await current.conversations.get(task.conversationId).then(
      () => task.conversationId, async () => (await current.conversations.create()).id);
    return current.agentTaskProposals.prepare(agentTaskRetryInput({
      task: { goal: task.goal, conversationId }, grant, resume, now: Date.now(),
    }));
  });
  ipcMain.handle("agent-tasks:start-over", async () => {
    const current = await services();
    await current.agentHarness.startOver();
    current.agentTaskScheduler.start();
  });
  ipcMain.handle("agent-tasks:submission-receipt", async (_event, value: unknown) => {
    const receipt = await (await services()).agentHarness.submissions.findByApplication(id(value));
    return receipt ? {
      id: receipt.id, jdId: receipt.jdId, resumeId: receipt.resumeId,
      resumeContentHash: receipt.resumeContentHash, company: receipt.company,
      role: receipt.role, targetUrl: receipt.targetUrl,
      siteApplicationId: receipt.siteApplicationId, status: receipt.status,
      createdAt: receipt.createdAt,
    } : undefined;
  });
  ipcMain.handle("agent-tasks:held-submissions", async () => resolution(await services()).list());
  ipcMain.handle("agent-tasks:resolve-submission", async (_event, intentId: unknown, decision: unknown) =>
    resolution(await services()).resolve(id(intentId), parseHeldSubmissionDecision(decision)));
}

export function parseHeldSubmissionDecision(value: unknown): HeldSubmissionDecision {
  if (value === "submitted" || value === "not_submitted") return value;
  throw new Error("投递核对结果无效");
}

function resolution(current: UserServices): SubmissionUserResolution {
  return new SubmissionUserResolution(
    current.agentHarness, current.applicationProposals, current.applications,
    (taskId) => current.managedResumeUploads.cleanupTask(taskId),
  );
}

function id(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 200) throw new Error("ID 无效");
  return value.trim();
}
