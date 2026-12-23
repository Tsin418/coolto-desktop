import { AgentHarnessServices } from "../../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence,
} from "../../src/agent-task/agent-harness-state-repository.js";
import { AgentTaskRunner } from "../../src/agent-task/agent-task-runner.js";
import { bindApprovalTaskWake } from "../../src/agent-task/approval-task-wake-bridge.js";
import { createDefaultStagePolicy } from "../../src/agent-task/stage-policy.js";
import { TaskLifecycleController } from "../../src/agent-task/task-lifecycle-controller.js";
import { ActionExecutorRegistry } from "../../src/approvals/executor-registry.js";
import { ApprovalManager } from "../../src/approvals/approval-manager.js";
import { ApprovalStore } from "../../src/approvals/approval-store.js";

const ACTIONS = ["resume.read", "browser.read", "browser.control", "browser.write", "browser.submit",
  "tracker.application.create", "task.lifecycle"];

/** One granted task in one conversation, run by the real runner; `during` is what the Agent does. */
export async function taskHarness(input: {
  allowedActions?: string[]; allowedDomains?: string[]; loopKind?: string; unattended?: boolean;
} = {}) {
  const allowedActions = input.allowedActions ?? ACTIONS;
  const services = new AgentHarnessServices("owner", new AgentHarnessStateRepository(
    "owner", new MemoryAgentHarnessStatePersistence()));
  const task = await services.tasks.create("conversation", "apply");
  const now = Date.now();
  await services.grants.create({
    ownerId: "owner", taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: input.allowedDomains ?? ["jobs.example"], blockedDomains: [], allowedActions,
    stagePolicy: createDefaultStagePolicy(allowedActions),
    jobCriteria: input.loopKind ? { loopKind: input.loopKind } : {},
    assetPolicy: {}, answerPolicy: {}, submissionBudget: {},
    unattended: input.unattended ?? true, validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 60 * 60_000).toISOString(), policyVersion: "be7",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  const executors = new ActionExecutorRegistry();
  executors.register("test.approval", { execute: async () => ({ summary: "ok" }) });
  const approvals = new ApprovalManager(new ApprovalStore(), executors);
  bindApprovalTaskWake(approvals, "conversation", services);
  const lifecycle = new TaskLifecycleController("conversation", services);
  const stages: string[] = [];
  let inRun: () => Promise<void> = async () => undefined;
  const runner = new AgentTaskRunner(services, {
    prompt: async () => {
      const current = await services.tasks.get(task.id);
      stages.push(services.stages.current(task.id, current.activeRunId!)!.stage);
      await inRun();
      if ((await services.tasks.get(task.id)).status === "running") {
        await lifecycle.wait({
          reason: "approval", eventTypes: ["approval.accepted", "approval.rejected"], summary: "waiting",
        });
      }
    },
    cancel: () => undefined, revokeBrowserAccess: () => undefined,
  });
  return {
    services, task, approvals, executors, lifecycle, runner, stages,
    during: (work: typeof inRun) => { inRun = work; },
    pendingTypes: async () => (await services.events.pending(task.id)).map((event) => event.type),
  };
}
