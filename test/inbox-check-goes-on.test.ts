import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import type { AgentHarnessStateV1 } from "../src/agent-task/agent-harness-state.js";
import { AgentHarnessStateRepository } from "../src/agent-task/agent-harness-state-repository.js";
import { AgentTaskRunner, type AgentTaskPromptRuntime } from "../src/agent-task/agent-task-runner.js";
import { AgentTaskScheduler } from "../src/agent-task/agent-task-scheduler.js";
import { TaskLifecycleController } from "../src/agent-task/task-lifecycle-controller.js";
import { agentTaskReview } from "../src/agent-task/task-review.js";
import type { AgentTaskDelegationInput } from "../src/desktop/shared/types.js";
import { mailScheduleLoopTemplate, resumeJobLoopTemplate } from "../src/tools/ai-native-loop-templates.js";

const DAY = 86_400_000;
const expiresAt = new Date(Date.now() + 7 * DAY).toISOString();
const inbox = mailScheduleLoopTemplate({
  conversationId: "chat", goal: "看求职邮件", directions: ["received"], browserWebmail: false,
  mailConnectionIds: ["gmail-1"], allowedDomains: [], pollIntervalMinutes: 15, validDays: 7,
});
const search = resumeJobLoopTemplate({
  conversationId: "chat", goal: "找后端岗位", resumeId: "resume-1", resumeTitle: "后端简历",
  resumeContentHash: "a".repeat(64), applicationDomains: [], validDays: 7,
  sources: [{ provider: "greenhouse", sourceKey: "acme", company: "Acme" }],
});

/** One computer: every `open` is a new start of the app on the same file. */
function computer() {
  let saved: AgentHarnessStateV1 | undefined;
  const persistence = {
    load: async () => saved && structuredClone(saved),
    save: async (state: AgentHarnessStateV1) => { saved = structuredClone(state); },
    clear: async () => { saved = undefined; },
  };
  return (prompt: AgentTaskPromptRuntime["prompt"] = async () => undefined) => {
    const services = new AgentHarnessServices("owner", new AgentHarnessStateRepository("owner", persistence));
    const runner = new AgentTaskRunner(services, {
      prompt, cancel: () => undefined, revokeBrowserAccess: () => undefined });
    return { services, runner, scheduler: new AgentTaskScheduler(services, runner) };
  };
}

async function create(services: AgentHarnessServices, input: AgentTaskDelegationInput): Promise<string> {
  const now = new Date().toISOString();
  const { conversationId, goal, connectorPolicy, ...grant } = input;
  const { task } = await services.tasks.provision({
    conversationId, goal, confirmedByUserAt: now,
    grant: { ...grant, connectorPolicy: connectorPolicy ?? {}, submissionBudget: {},
      validFrom: now, expiresAt, policyVersion: "test" },
  });
  return task.id;
}

const texts = (input: AgentTaskDelegationInput) => agentTaskReview({ ...input, expiresAt }).stops.map((line) => line.text);

// The card says it goes on the next time Coolto opens. It stayed paused, and nobody read the mail.
for (const how of ["closed", "closed too early", "crashed"] as const) {
  test(`an inbox check goes on by itself after Coolto ${how} in the middle of one`, async () => {
    const open = computer();
    const before = open(async () => {
      if (how === "crashed") return new Promise(() => undefined);
      before.runner.interrupt();
      if (how === "closed too early") throw new Error("运行时正在退出");
      return { stoppedByUser: true };
    });
    const id = await create(before.services, inbox);
    const run = before.runner.start(id).catch(() => undefined);
    if (how !== "crashed") await run;
    else while ((await before.services.tasks.get(id)).status !== "running") await new Promise(setImmediate);

    let checks = 0;
    const after = open(async () => { checks += 1; return { stoppedByUser: true }; });
    await after.runner.recoverInterrupted();
    assert.equal((await after.services.tasks.get(id)).status, "waiting");
    assert.equal(await after.services.tasks.lastReport(id), null, "the page shows no internal code");
    await after.scheduler.tick(Date.now() + 60_000);
    assert.equal(checks, 1);
    assert.ok(texts(inbox).includes("关掉 Coolto 就暂停，下次打开接着做"));
  });
}

test("a check the user paused stays paused, whatever happens to the app", async () => {
  const open = computer();
  const first = open(async () => ({ stoppedByUser: true }));
  const id = await create(first.services, inbox);
  await first.runner.start(id);
  assert.equal((await first.services.tasks.get(id)).status, "paused");
  let checks = 0;
  const second = open(async () => { checks += 1; });
  await second.runner.recoverInterrupted();
  await second.scheduler.tick(Date.now() + DAY);
  assert.equal(checks, 0);
});

// The computer woke up before its network did, one check failed, and that was the last one ever.
test("a failed check is tried again at the next interval, and only the third in a row ends the task", async () => {
  let online = false;
  const { services, runner, scheduler } = computer()(async () => {
    if (!online) throw new Error("网络连接失败");
    return { stoppedByUser: false };
  });
  const id = await create(services, inbox);
  let now = Date.now();
  const check = async () => { await scheduler.tick(now); now += 16 * 60_000; return services.tasks.get(id); };
  const first = await check();
  assert.equal(first.status, "waiting");
  assert.ok(Math.abs(Date.parse(first.waiting!.wakeAfter!) - Date.now() - 15 * 60_000) < 5_000);
  assert.equal(await services.tasks.lastReport(id), "网络连接失败", "the page says what went wrong");
  assert.equal((await check()).status, "waiting");
  const ended = await check();
  assert.equal(ended.status, "failed");
  assert.ok(ended.terminalAt);
  await assert.rejects(runner.start(id));
});

test("a check that went well in between starts the count again", async () => {
  let answer: "fails" | "waits" = "fails";
  const { services, scheduler } = computer()(async () => {
    if (answer === "fails") throw new Error("网络连接失败");
    await new TaskLifecycleController("chat", services).wait({
      reason: "timer", summary: "没有新邮件", eventTypes: [], wakeAfter: new Date(Date.now() + 60_000).toISOString() });
  });
  const id = await create(services, inbox);
  let now = Date.now();
  for (const next of ["fails", "fails", "waits", "fails", "fails"] as const) {
    answer = next;
    await scheduler.tick(now);
    now += 16 * 60_000;
    assert.equal((await services.tasks.get(id)).status, "waiting", next);
  }
});

test("a job search that fails ends, and says why", async () => {
  const { services, runner } = computer()(async () => { throw new Error("网络连接失败"); });
  const id = await create(services, search);
  await assert.rejects(runner.start(id));
  assert.equal((await services.tasks.get(id)).status, "failed");
  assert.equal(await services.tasks.lastReport(id), "网络连接失败");
});

// Looking for jobs opens pages and costs more: it waits for the user, so its card says that instead.
test("other tasks cut short wait for the user, and say so before they start", async () => {
  const open = computer();
  const before = open(async () => { before.runner.interrupt(); });
  const id = await create(before.services, search);
  await before.runner.start(id);
  assert.equal((await before.services.tasks.get(id)).status, "paused");
  const promised = texts(search);
  assert.ok(!promised.includes("关掉 Coolto 就暂停，下次打开接着做"));
  assert.ok(promised.some((line) => line.includes("点「继续」")), promised.join("\n"));
});
