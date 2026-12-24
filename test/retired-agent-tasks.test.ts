import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { knownTexts } from "../src/desktop/renderer/src/i18n/locale.js";

// Four kinds of scheduled tasks are gone. A computer may still hold them, waiting to wake up,
// with drafts and briefs the user wants to read.
const userData = await mkdtemp(join(tmpdir(), "coolto-retired-tasks-"));
(globalThis as Record<string, unknown>).__cooltoRetiredTasksStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubSource = "const stub = globalThis.__cooltoRetiredTasksStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ElectronAgentHarnessPersistence } = await import("../src/desktop/main/agent-task/electron-agent-harness-persistence.js");
const { AgentHarnessStateRepository } = await import("../src/agent-task/agent-harness-state-repository.js");
const { AgentHarnessServices } = await import("../src/agent-task/agent-harness-services.js");
const { AgentTaskScheduler } = await import("../src/agent-task/agent-task-scheduler.js");
const { createAgentTaskRuntime } = await import("../src/desktop/main/agent-task/create-agent-task-runner.js");
const { listAgentTaskViews, readAgentTaskDetail } = await import("../src/desktop/main/agent-task/agent-task-view.js");
const { deleteAgentTask } = await import("../src/desktop/main/agent-task/agent-task-deletion.js");
const { agentTaskRetryInput } = await import("../src/desktop/main/agent-task/agent-task-retry.js");
const { normalizeTaskInput } = await import("../src/desktop/main/agent-task/agent-task-proposal-input.js");

const API = "https://api.example.com";
const OWNER = "owner";
const RETIRED = {
  application_follow_up: ["application.loop.read", "follow_up.write"],
  interview_briefing: ["application.loop.read", "resume.read", "experience.read", "briefing.write"],
  application_strategy: ["strategy.read", "strategy.write"],
  risk_deadline_watch: ["mail.read", "mail.classify", "risk.write", "reminder.prepare"],
} as const;
const KINDS = Object.keys(RETIRED) as Array<keyof typeof RETIRED>;
const STATUSES = ["queued", "waiting", "paused", "running", "completed"] as const;
test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

function open() {
  const repository = new AgentHarnessStateRepository(OWNER, new ElectronAgentHarnessPersistence(API, OWNER));
  return { repository, services: new AgentHarnessServices(OWNER, repository) };
}

/** What the app of last month left on disk: due at once, in every state a task can be in. */
async function writeOldState() {
  const { repository, services } = open();
  const past = new Date(Date.now() - 60_000).toISOString();
  const written: Array<{ id: string; status: (typeof STATUSES)[number] }> = [];
  for (const kind of KINDS) for (const status of STATUSES) {
    if (status === "running" && kind !== KINDS[0]) continue; // Only one task ever runs at a time.
    const task = await services.tasks.create(`chat-${kind}-${status}`, `${kind} ${status}`);
    await services.grants.create({
      ownerId: OWNER, taskId: task.id, taskGoalHash: task.goalHash,
      allowedDomains: [], blockedDomains: [], allowedActions: [...RETIRED[kind], "task.lifecycle"],
      jobCriteria: { loopKind: kind }, assetPolicy: { applicationId: "app-1" }, answerPolicy: {},
      connectorPolicy: { loopKind: kind, autoStartAfter: past }, submissionBudget: {},
      unattended: true, validFrom: past, expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      policyVersion: "be7", confirmedByUserAt: past,
    });
    written.push({ id: task.id, status });
  }
  await repository.update((state) => {
    for (const { id, status } of written) {
      const task = state.tasks.find((value) => value.id === id)!;
      task.status = status;
      if (status === "completed") task.terminalAt = past;
      if (status === "waiting") {
        task.waiting = { reason: "timer", wakeAfter: past, eventTypes: ["timer.ready"] };
      }
      if (status !== "running") continue;
      const run = {
        version: 1 as const, id: `run-${id}`, taskId: id, ownerId: OWNER, sequence: 1,
        wakeCause: "timer" as const, wakeEventIds: [], status: "running" as const,
        modelCalls: 1, toolCalls: 1, startedAt: past, endedAt: null, stopReason: null,
      };
      state.runs.push(run);
      task.activeRunId = run.id;
    }
    const base = { version: 1 as const, ownerId: OWNER, contentHash: "h", createdAt: past };
    const taskOf = (kind: string) => state.tasks.find((task) => task.goal === `${kind} queued`)!.id;
    state.aiNativeArtifacts.push(
      { ...base, id: "a1", dedupeKey: "1", taskId: taskOf("application_follow_up"), kind: "follow_up_draft",
        applicationId: "app-1", subject: "跟进后端岗位", body: "您好，想了解进展。", scheduledFor: past, timezone: "Asia/Shanghai" },
      { ...base, id: "a2", dedupeKey: "2", taskId: taskOf("interview_briefing"), kind: "interview_brief",
        applicationId: "app-1", interviewId: "i-1", title: "面试简报",
        sections: [{ heading: "重点", content: "系统设计", sourceRefs: ["jd:jd-1"] }] },
      { ...base, id: "a3", dedupeKey: "3", taskId: taskOf("application_strategy"), kind: "strategy_proposal",
        snapshotHash: "s", title: "复盘", summary: "先看来源", recommendations: ["少投重复岗位"], caveat: "仅供参考" },
      { ...base, id: "a4", dedupeKey: "4", taskId: taskOf("risk_deadline_watch"), kind: "risk_notice",
        applicationId: null, severity: "review", title: "测评截止", rationale: "周五前", evidenceQuotes: ["Friday"], deadlineAt: null },
    );
  });
  return written;
}

async function startApp() {
  const { services } = open();
  const prompts: string[] = [];
  const { agentTasks, agentTaskScheduler } = await createAgentTaskRuntime(
    services,
    { prompt: async ({ text }: { text: string }) => { prompts.push(text); return {}; }, cancelTaskRun: () => undefined, isRunning: false } as never,
    { bindSource: () => undefined, clearProjection: () => undefined, setProjection: () => undefined } as never,
    { subscribeState: () => () => undefined, revokeWriteAccess: () => undefined } as never,
    { getActiveTab: () => undefined, listTabs: () => [] } as never,
    () => ({ isOpen: true }) as never,
    async () => undefined,
  );
  agentTaskScheduler.dispose();
  return { services, agentTasks, prompts };
}

test("old scheduled tasks end quietly when the app starts, and none of them runs again", async () => {
  const written = await writeOldState();
  const { services, agentTasks, prompts } = await startApp();

  const views = await listAgentTaskViews(services);
  assert.equal(views.length, written.length, "none of them disappears");
  assert.ok(views.every((task) => task.retired));
  for (const { id, status } of written) {
    const task = views.find((view) => view.id === id)!;
    assert.equal(task.status, status === "completed" ? "completed" : "canceled", `${status} task`);
    await assert.rejects(agentTasks.start(id));
    await assert.rejects(agentTasks.resume(id));
    const { grant } = await services.grants.getActive(id);
    assert.throws(() => agentTaskRetryInput({
      task: { conversationId: "c", goal: "g" }, grant: grant!, now: Date.now(),
    }), /这类任务已停用，不能重新开始；以前的结果还能查看/u);
  }
  await new AgentTaskScheduler(services, agentTasks).tick(Date.now() + 3_600_000);
  assert.deepEqual(prompts, [], "no model call was spent on them");
});

test("their results can still be read, also by a page of this version, and then deleted", async () => {
  const { services, agentTasks } = await startApp();
  const views = await listAgentTaskViews(services);
  const kinds = new Set<string>();
  for (const { id } of views) {
    const detail = await readAgentTaskDetail(services, id);
    assert.equal(detail.task.retired, true);
    for (const artifact of detail.artifacts) {
      kinds.add(artifact.kind);
      // The other two show what the model wrote.
      if (["follow_up_draft", "interview_brief"].includes(artifact.kind)) {
        assert.ok(knownTexts()[artifact.summary], `stays Chinese in the English window: ${artifact.summary}`);
      }
    }
    assert.ok(detail.grant?.review.does.length, "the review has words for a task it no longer knows");
  }
  assert.deepEqual([...kinds].sort(),
    ["follow_up_draft", "interview_brief", "risk_notice", "strategy_proposal"]);
  for (const { id } of views) await deleteAgentTask(services, agentTasks, id);
  assert.deepEqual(await listAgentTaskViews(open().services), []);
});

// A task put together in a chat could hold these permissions too, and "start over" answered with their codes.
test("a finished task that could also do something that is gone starts over without that part", () => {
  const past = "2026-11-01T00:00:00.000Z";
  const grant = {
    allowedDomains: [], blockedDomains: [], jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, unattended: true,
    allowedActions: ["application.loop.read", "resume.read", "strategy.read", "task.lifecycle"],
    validFrom: past, expiresAt: "2026-11-08T00:00:00.000Z",
  };
  const input = agentTaskRetryInput({
    task: { conversationId: "c", goal: "整理我的投递" }, grant: grant as never, now: Date.now() });
  assert.deepEqual(normalizeTaskInput(input).allowedActions, ["resume.read", "task.lifecycle"]);
});

test("a task of a kind that still exists is not touched", async () => {
  const { services } = open();
  const task = await services.tasks.create("chat-mail", "check mail");
  const now = Date.now();
  await services.grants.create({
    ownerId: OWNER, taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: [], blockedDomains: [], allowedActions: ["mail.read", "task.lifecycle"],
    jobCriteria: { loopKind: "mail_app_schedule" }, assetPolicy: {}, answerPolicy: {},
    connectorPolicy: { loopKind: "mail_app_schedule" }, submissionBudget: {}, unattended: true,
    validFrom: new Date(now - 1_000).toISOString(), expiresAt: new Date(now + 86_400_000).toISOString(),
    policyVersion: "be7", confirmedByUserAt: new Date(now).toISOString(),
  });
  await services.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  await services.tasks.setHostStatus(task.id, "paused");
  const [view] = await listAgentTaskViews((await startApp()).services);
  assert.deepEqual([view?.status, view?.retired], ["paused", false]);
});
