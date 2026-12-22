import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import type { AgentHarnessStateV1 } from "../src/agent-task/agent-harness-state.js";
import { AgentHarnessStateRepository, type AgentHarnessStatePersistence } from
  "../src/agent-task/agent-harness-state-repository.js";
import { AgentTaskRunner } from "../src/agent-task/agent-task-runner.js";
import type { AgentTaskStatus } from "../src/agent-task/task-types.js";
import { TaskLifecycleController } from "../src/agent-task/task-lifecycle-controller.js";
import { readAgentTaskDetail } from "../src/desktop/main/agent-task/agent-task-view.js";
import { deleteAgentTask } from "../src/desktop/main/agent-task/agent-task-deletion.js";
import { AgentTaskProposalService } from
  "../src/desktop/main/agent-task/agent-task-proposal-service.js";
import { agentTaskRetryInput } from "../src/desktop/main/agent-task/agent-task-retry.js";

const DAY = 86_400_000;

class SharedPersistence implements AgentHarnessStatePersistence {
  public state: AgentHarnessStateV1 | undefined;
  public async load() { return this.state ? structuredClone(this.state) : undefined; }
  public async save(state: AgentHarnessStateV1) { this.state = structuredClone(state); }
  public async clear() { this.state = undefined; }
}

function open(persistence = new SharedPersistence()) {
  const services = new AgentHarnessServices(
    "owner", new AgentHarnessStateRepository("owner", persistence),
  );
  return { services, persistence };
}

async function grantedTask(services: AgentHarnessServices, extra: Record<string, unknown> = {}) {
  const now = Date.now();
  return services.tasks.provision({
    conversationId: "conversation", goal: "Find roles",
    grant: {
      allowedDomains: ["jobs.example"], blockedDomains: ["evil.example"],
      allowedActions: ["browser.read", "task.lifecycle"],
      jobCriteria: { city: "Berlin" }, assetPolicy: {}, answerPolicy: {}, connectorPolicy: {},
      submissionBudget: {}, unattended: true,
      validFrom: new Date(now - 1_000).toISOString(),
      expiresAt: new Date(now + 7 * DAY - 1_000).toISOString(), policyVersion: "test",
      ...extra,
    },
    confirmedByUserAt: new Date(now).toISOString(),
  });
}

function runnerFor(services: AgentHarnessServices, prompt: (text: string) => Promise<void>) {
  const seen: string[] = [];
  let canceled = 0;
  const runner = new AgentTaskRunner(services, {
    prompt: async (_id, text) => { seen.push(text); await prompt(text); },
    cancel: () => { canceled += 1; }, revokeBrowserAccess: () => undefined,
  });
  return { runner, seen, canceled: () => canceled };
}

test("a task can be deleted in every state, also after a restart", async () => {
  const statuses: AgentTaskStatus[] = [
    "draft", "awaiting_consent", "queued", "running", "waiting", "paused",
    "completed", "partially_completed", "failed", "canceled", "expired",
  ];
  for (const status of statuses) {
    const { services, persistence } = open();
    const { task } = await grantedTask(services);
    await services.tasks.startRun({ taskId: task.id, wakeCause: "user" });
    const other = await grantedTask(services);
    persistence.state!.tasks.find((value) => value.id === task.id)!.status = status;
    if (status !== "running") {
      persistence.state!.tasks.find((value) => value.id === task.id)!.activeRunId = null;
    }
    const reopened = open(persistence);
    const { runner } = runnerFor(reopened.services, async () => undefined);
    await runner.recoverInterrupted();
    await deleteAgentTask(reopened.services, runner, task.id);
    assert.deepEqual((await reopened.services.tasks.list()).map((value) => value.id), [other.task.id], status);
    const state = persistence.state!;
    for (const field of ["runs", "grants", "events", "actionTokens", "policyDecisions"] as const) {
      assert.equal(state[field].some((value) => (value as { taskId?: string }).taskId === task.id),
        false, `${status}: ${field}`);
    }
  }
});

test("deleting a running task stops it first and its late ending is no error", async () => {
  const { services } = open();
  const { task } = await grantedTask(services);
  let release: () => void = () => undefined;
  const { runner, canceled } = runnerFor(services, () => new Promise((resolve) => { release = resolve; }));
  const running = runner.start(task.id);
  while ((await services.tasks.get(task.id)).status !== "running") await new Promise(setImmediate);
  await deleteAgentTask(services, runner, task.id);
  assert.equal(canceled(), 1);
  release();
  await running;
  assert.deepEqual(await services.tasks.list(), []);
});

test("deleting a task keeps its submissions: they still guard against a second application", async () => {
  const { services, persistence } = open();
  const { task } = await grantedTask(services);
  const run = await services.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  const intent = await services.submissions.createIntent({
    taskId: task.id, runId: run.id, actionTokenId: null, applicationProposalId: "p",
    jdId: "jd", resumeId: "resume", resumeTitle: "R", resumeContentHash: "a".repeat(64),
    company: "Acme", role: "Engineer", targetUrl: "https://jobs.example/1", tabId: "t",
    submitFillId: "s", preparedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 60_000).toISOString(), submitBy: "user",
  });
  await services.submissionDecisions.handOver(intent.id, new Date().toISOString());
  const { runner } = runnerFor(services, async () => undefined);
  await deleteAgentTask(services, runner, task.id);
  assert.equal((await services.submissionDecisions.listHeld())[0]?.intent.id, intent.id);
  await services.submissionDecisions.closeAsNotSubmitted(intent.id, new Date().toISOString());
  assert.deepEqual(await services.submissionDecisions.listHeld(), []);
  assert.equal(persistence.state!.submissionReceipts.length, 1);
});

test("retry offers the approved scope again with a fresh validity of the same length", async () => {
  const { services } = open();
  const { task, grant } = await grantedTask(services, {
    connectorPolicy: { loopKind: "application_strategy", autoStartAfter: new Date(Date.now() - DAY).toISOString() },
  });
  const later = Date.now() + 40 * DAY;
  const input = agentTaskRetryInput({ task, grant, now: later });
  assert.equal(input.goal, "Find roles");
  assert.deepEqual(input.allowedDomains, ["jobs.example"]);
  assert.deepEqual(input.blockedDomains, ["evil.example"]);
  assert.deepEqual(input.allowedActions, ["browser.read", "task.lifecycle"]);
  assert.deepEqual(input.jobCriteria, { city: "Berlin" });
  assert.equal(Date.parse(input.expiresAt) - later, 7 * DAY);
  assert.equal("autoStartAfter" in input.connectorPolicy!, false, "a start time in the past is dropped");
  assert.equal(input.connectorPolicy!.loopKind, "application_strategy");
});

test("retry uses the resume as it is now, and only after the user confirmed again", async () => {
  const { services } = open();
  const { task, grant } = await grantedTask(services, {
    assetPolicy: {
      resumeId: "resume-1", resumeTitle: "Old", resumeContentHash: "a".repeat(64),
      submissionMode: "confirm_each",
    },
  });
  await services.tasks.setHostStatus(task.id, "failed");
  const resume = { title: "New", contentHash: "b".repeat(64), status: "active", qualityStatus: "passed" };
  const input = agentTaskRetryInput({ task, grant, resume, now: Date.now() });
  assert.equal(input.assetPolicy.resumeTitle, "New");
  assert.equal(input.assetPolicy.resumeContentHash, "b".repeat(64));
  assert.equal(input.assetPolicy.submissionMode, "confirm_each");
  assert.throws(() => agentTaskRetryInput({
    task, grant, resume: { ...resume, status: "archived" }, now: Date.now(),
  }), /简历/u);

  const proposals = new AgentTaskProposalService(services);
  const proposal = proposals.prepare(input);
  assert.equal((await services.tasks.list()).length, 1, "nothing runs before the confirmation");
  const next = await proposals.execute(proposal.id);
  assert.equal((await services.tasks.get(next)).status, "queued");
  assert.equal((await services.tasks.get(task.id)).status, "failed");
});

for (const clock of ["running", "standing still"]) test(`a changed Profile no longer strands a waiting task: the next run is told to read it again (clock ${clock})`, async (context) => {
  // Two checkpoints can share a millisecond, and a clock can be set back: the newest is the one written last.
  if (clock === "standing still") context.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { services } = open();
  let version = 1;
  services.profilePreferenceContext = async () => ({
    profileVersion: version, profileLocalVersion: version, resolutionHash: "a".repeat(64),
  });
  const { task } = await grantedTask(services);
  const { runner, seen } = runnerFor(services, async () => {
    await new TaskLifecycleController("conversation", services)
      .wait({ reason: "external_event", eventTypes: ["mail.received"], summary: "wait" });
  });
  await runner.start(task.id);
  version = 2;
  assert.equal((await runner.resume(task.id)).status, "waiting");
  assert.equal(seen.length, 2);
  assert.match(seen[1]!, /Profile 或偏好[\s\S]*重新读取/u);
  assert.doesNotMatch(seen[0]!, /Profile 或偏好/u);
  await runner.resume(task.id);
  assert.doesNotMatch(seen[2]!, /Profile 或偏好/u, "the new checkpoint saw the new Profile");
});

test("the task page can say why a run ended: the Agent's summary or the error", async () => {
  const { services } = open();
  const { task } = await grantedTask(services);
  const lifecycle = new TaskLifecycleController("conversation", services);
  const good = runnerFor(services, async () => { await lifecycle.wait({
    reason: "external_event", eventTypes: ["mail.received"], summary: "已看完 3 个岗位",
  }); });
  assert.equal((await readAgentTaskDetail(services, task.id)).lastReport, null);
  await good.runner.start(task.id);
  assert.equal((await readAgentTaskDetail(services, task.id)).lastReport, "已看完 3 个岗位");
  const bad = runnerFor(services, async () => { throw new Error("模型接口返回 401"); });
  await assert.rejects(bad.runner.resume(task.id));
  const failed = await readAgentTaskDetail(services, task.id);
  assert.equal(failed.task.status, "failed");
  assert.equal(failed.lastReport, "模型接口返回 401");
  const silent = await grantedTask(services);
  const quiet = runnerFor(services, async () => undefined);
  assert.equal((await quiet.runner.start(silent.task.id)).status, "failed");
  assert.match((await readAgentTaskDetail(services, silent.task.id)).lastReport ?? "", /没有说明结果/u);
});
