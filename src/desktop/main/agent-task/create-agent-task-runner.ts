import { AgentTaskRunner } from "../../../agent-task/agent-task-runner.js";
import type { AgentHarnessServices } from "../../../agent-task/agent-harness-services.js";
import type { DesktopAgentRuntime } from "../agent-runtime.js";
import type { BrowserAgentStatusBridge } from "../browser/browser-agent-status-bridge.js";
import type { BrowserPageOperator } from "../../../browser/types.js";
import type { BrowserAgentController } from "../../../browser/agent-control-types.js";
import { AgentTaskScheduler } from "../../../agent-task/agent-task-scheduler.js";
import { BrowserAgentProjectionCoordinator } from "./browser-agent-projection-coordinator.js";
import type { BrowserState } from "../../shared/types.js";
import { recordManagedTaskStatus } from "../../../diagnostics/record-product-action.js";
import type { QuietInboxCheck } from "../../../inbox-signals/quiet-inbox-check.js";
import { stopRetiredTasks } from "../../../agent-task/retired-loops.js";
import { reviveLostApprovals } from "../../../agent-task/revive-lost-approvals.js";
import type { TaskNotices } from "./task-notices.js";
import { isAgentHarnessStateUnreadable } from "../../../agent-task/agent-harness-state-unreadable.js";

export async function createAgentTaskRuntime(
  services: AgentHarnessServices,
  agent: DesktopAgentRuntime,
  status: BrowserAgentStatusBridge,
  browser: BrowserPageOperator,
  browserController: BrowserAgentController,
  openVisibleBrowser: () => BrowserState | Promise<BrowserState>,
  cleanupTask: (taskId: string) => Promise<void>,
  notices?: Pick<TaskNotices, "taskChanged">,
  quietInbox?: QuietInboxCheck,
): Promise<{ agentTasks: AgentTaskRunner; agentTaskScheduler: AgentTaskScheduler }> {
  const projection = new BrowserAgentProjectionCoordinator(
    services, status, browserController, browser,
  );
  status.bindSource(() => projection.dispose());
  // A page the user still has to submit reads the staged resume when it is sent.
  const cleanupUnlessHeld = async (taskId: string) => {
    const held = await services.submissionDecisions.listHeld();
    if (held.some(({ intent }) => intent.taskId === taskId && intent.submitBy === "user")) return;
    await cleanupTask(taskId);
  };
  const changed = async (task: import("../../../agent-task/task-types.js").AgentTaskV1) => {
    recordManagedTaskStatus(task.status, { taskId: task.id });
    notices?.taskChanged(task);
    await projection.taskChanged(task);
    if (["completed", "partially_completed", "failed", "canceled", "expired"]
      .includes(task.status)) await cleanupUnlessHeld(task.id).catch(() => undefined);
  };
  const agentTasks = new AgentTaskRunner(services, {
    prompt: async (conversationId, content) => {
      const { lastRun } = await agent.prompt({ conversationId, text: content });
      return { stoppedByUser: lastRun?.status === "cancelled" };
    },
    cancel: () => agent.cancelTaskRun(),
    revokeBrowserAccess: (reason) => browser.revokeWriteAccess(reason),
    cleanupTask: cleanupUnlessHeld,
  }, changed);
  const agentTaskScheduler = new AgentTaskScheduler(
    services,
    agentTasks,
    async (taskId) => {
      if (agent.isRunning) throw new Error("Agent runtime 正在完成当前审批");
      const active = await services.grants.getActive(taskId);
      const needsBrowser = active.grant?.allowedActions
        .some((action) => action.startsWith("browser."));
      if (!needsBrowser) return;
      if (!(await openVisibleBrowser()).isOpen) {
        throw new Error("内置浏览器没能打开，任务先等着");
      }
    },
    async (task, now) => await quietInbox?.nextWake(task, now) ?? null,
  );
  try {
    await agentTasks.recoverInterrupted();
    await stopRetiredTasks(services);
    await reviveLostApprovals(services);
    await projection.initialize();
  } catch (error) {
    // A damaged state file costs only the agent tasks: the rest of the account's services
    // still build, and every agent-task call reports the same path-free error. The file is
    // kept (the persistence recorded the diagnostic) and the scheduler stays idle until the
    // user starts over from the task page.
    if (!isAgentHarnessStateUnreadable(error)) throw error;
    status.clearProjection();
    return { agentTasks, agentTaskScheduler };
  }
  agentTaskScheduler.start();
  return { agentTasks, agentTaskScheduler };
}
