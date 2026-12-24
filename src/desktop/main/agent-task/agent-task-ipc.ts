import type { IpcMain } from "electron";

import { mailScheduleLoopTemplate, resumeJobLoopTemplate } from
  "../../../tools/ai-native-loop-templates.js";
import type { AgentTaskDetailView, BrowserState } from "../../shared/types.js";
import type { UserServices } from "../user-services.js";
import { AGENT_TASK_CONTROL_IPC_CHANNELS, registerAgentTaskControlIpc } from
  "./agent-task-control-ipc.js";
import { parseMailScheduleLoopInput, parseResumeJobLoopInput, parseTaskId } from
  "./agent-task-loop-input.js";
import { listAgentTaskViews, readAgentTaskDetail } from "./agent-task-view.js";
import { saveLeadAsJob } from "./lead-job.js";
import { assertMailConnectionsBelongToAccount } from "./validate-mail-schedule-connections.js";

export const AGENT_TASK_IPC_CHANNELS = [
  "agent-tasks:list", "agent-tasks:get",
  "agent-tasks:execute-proposal", "agent-tasks:start", "agent-tasks:resume",
  "agent-tasks:pause", "agent-tasks:cancel",
  "agent-tasks:prepare-resume-job-loop", "agent-tasks:prepare-mail-schedule-loop",
  "agent-tasks:save-lead", "agent-tasks:dismiss-lead",
  ...AGENT_TASK_CONTROL_IPC_CHANNELS,
] as const;

/** A task set up in a dialog gets a chat of its own when it starts. */
const OWN_CHAT = "";

export function registerAgentTaskIpc(
  ipcMain: IpcMain,
  services: () => Promise<UserServices>,
  openVisibleBrowser: OpenVisibleBrowser,
): void {
  ipcMain.handle("agent-tasks:list", async () =>
    listAgentTaskViews((await services()).agentHarness));
  ipcMain.handle("agent-tasks:get", async (_event, taskId: unknown) =>
    readAgentTaskDetail((await services()).agentHarness, parseTaskId(taskId)));
  registerAgentTaskControlIpc(ipcMain, services);
  ipcMain.handle("agent-tasks:prepare-resume-job-loop", async (_event, value: unknown) => {
    const current = await services();
    const input = parseResumeJobLoopInput(value);
    const resume = await current.resumes.getResume(input.resumeId);
    if (resume.status !== "active" || resume.qualityStatus !== "passed") {
      throw new Error("只有已保存、未归档且达标的简历才能用来自动找岗");
    }
    return current.agentTaskProposals.prepare(resumeJobLoopTemplate({
      ...input, conversationId: OWN_CHAT,
      resumeTitle: resume.title, resumeContentHash: resume.contentHash,
    }));
  });
  ipcMain.handle("agent-tasks:prepare-mail-schedule-loop", async (_event, value: unknown) => {
    const current = await services();
    const input = parseMailScheduleLoopInput(value);
    const available = new Set((await current.mailConnections.list()).map((item) => item.id));
    assertMailConnectionsBelongToAccount(input.mailConnectionIds, available);
    return current.agentTaskProposals.prepare(
      mailScheduleLoopTemplate({ ...input, conversationId: OWN_CHAT }));
  });
  ipcMain.handle("agent-tasks:execute-proposal", async (_event, value: unknown) => {
    const current = await services();
    const taskId = await current.agentTaskProposals.execute(parseTaskId(value));
    return readAgentTaskDetail(current.agentHarness, taskId);
  });
  for (const action of ["start", "resume", "pause", "cancel"] as const) {
    ipcMain.handle(`agent-tasks:${action}`, async (_event, value: unknown) => {
      const current = await services();
      const taskId = parseTaskId(value);
      const begins = action === "start" || action === "resume";
      const detail = begins ? await readAgentTaskDetail(current.agentHarness, taskId) : { grant: null };
      await runAgentTaskAction(
        action,
        detail,
        openVisibleBrowser,
        () => current.agentTasks[action](taskId).then(() => undefined, async (error: unknown) => {
          // The scheduler may have started it a moment earlier; then it does what was asked.
          if (begins && (await current.agentHarness.tasks.get(taskId)).status === "running") return;
          throw error;
        }),
      );
      return readAgentTaskDetail(current.agentHarness, taskId);
    });
  }
  ipcMain.handle("agent-tasks:save-lead", async (_event, taskId: unknown, leadId: unknown) => {
    const current = await services();
    return saveLeadAsJob(current.agentHarness, current.jds, parseTaskId(taskId), parseTaskId(leadId));
  });
  ipcMain.handle("agent-tasks:dismiss-lead", async (
    _event, taskId: unknown, leadId: unknown, dismissed: unknown,
  ) => {
    if (typeof dismissed !== "boolean") throw new Error("ID 无效");
    await (await services()).agentHarness.leadDecisions
      .setDismissed(parseTaskId(taskId), parseTaskId(leadId), dismissed);
  });
}

export type OpenVisibleBrowser = () => BrowserState | Promise<BrowserState>;

export async function runAgentTaskAction(
  action: "start" | "resume" | "pause" | "cancel",
  detail: Pick<AgentTaskDetailView, "grant">,
  openVisibleBrowser: OpenVisibleBrowser,
  execute: () => Promise<void>,
): Promise<void> {
  const needsBrowser = (action === "start" || action === "resume") &&
    detail.grant?.revokedAt === null && detail.grant.usesBrowser;
  if (needsBrowser) {
    const state = await openVisibleBrowser();
    if (!state.isOpen) throw new Error("内置浏览器没能打开，任务还没有开始，请再试一次");
  }
  await execute();
}
