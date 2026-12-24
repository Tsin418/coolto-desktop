import assert from "node:assert/strict";
import test from "node:test";

import { AgentTaskScheduler } from "../src/agent-task/agent-task-scheduler.js";
import { ManagedTaskPolicyHooks } from "../src/agent-task/managed-task-policy-hooks.js";
import { createBrowserWriteAccessExecutor } from "../src/browser/browser-write-access-executor.js";
import type { BrowserAgentController } from "../src/browser/agent-control-types.js";
import type { BrowserPageOperator } from "../src/browser/types.js";
import { toolsForConversationRun } from "../src/desktop/main/agent-task/conversation-tool-scope.js";
import { createRequestWriteAccessTool } from "../src/tools/browser/request-write-access.js";
import { applyToolCapabilities } from "../src/tools/tool-capabilities.js";
import { taskHarness } from "./support/task-harness.js";

const APPLY = "https://jobs.example/apply";

async function setup(input: Parameters<typeof taskHarness>[0] = {}) {
  const base = await taskHarness(input);
  let page = { id: "tab-1", url: APPLY, title: "后端工程师申请" };
  const granted: string[] = [];
  const operator = {
    checkWriteAccess: () => ({ ok: false, message: "写权限尚未授予。" }), isReviewing: () => false,
    grantWriteAccess: (reason: string) => { granted.push(reason); },
    activeWriteTarget: () => ({ tabId: page.id, origin: new URL(page.url).origin, title: page.title }),
  } as unknown as BrowserPageOperator;
  base.executors.register("browser.write_access", createBrowserWriteAccessExecutor(operator));
  const ask = createRequestWriteAccessTool(operator, base.approvals, {
    running: () => base.services.tasks.findRunningByConversation("conversation"),
    access: base.services.pageAccess,
  });
  const tools = applyToolCapabilities([ask, ...["browser_snapshot", "browser_fill_field", "browser_click_element"]
    .map((name) => ({ name, label: name, description: "", parameters: {} as never,
      execute: async () => ({ content: [], details: { tab: page } }) }))]);
  const hooks = new ManagedTaskPolicyHooks({
    conversationId: "conversation", services: base.services, tools, sitePolicyAllows: () => true,
    browser: { getActiveTab: () => page, listTabs: () => [page] } as unknown as BrowserAgentController,
  });
  let id = 0;
  /** Calls a tool the way the Agent loop does; returns why it was refused, or undefined. */
  const use = async (name: string): Promise<string | undefined> => {
    const args = name === "request_write_access" ? { reason: "填写申请表" } : {};
    const toolCall = { type: "toolCall" as const, name, id: String(id += 1), arguments: args };
    const assistantMessage = { content: [toolCall] } as never;
    const blocked = await hooks.beforeToolCall({ toolCall, args, assistantMessage, context: {} as never });
    if (blocked) return blocked.reason;
    const outcome = await tools.find((tool) => tool.name === name)!.execute(toolCall.id, args as never)
      .then((result) => ({ result, error: undefined }), (error: Error) => ({ result: undefined, error }));
    await hooks.afterToolCall({
      toolCall, args, assistantMessage, context: {} as never, isError: Boolean(outcome.error),
      result: outcome.result ?? { content: [], details: {} },
    });
    return outcome.error?.message;
  };
  const seen: Array<string | undefined> = [];
  const steps = (...names: string[]) => base.during(async () => {
    for (const name of names) seen.push(await use(name));
  });
  return {
    ...base, seen, steps, use, granted,
    goTo: (next: Partial<typeof page>) => { page = { ...page, ...next }; },
    card: () => base.approvals.listPending().find((request) => request.actionType === "browser.write_access"),
    wake: () => base.runner.resumeFromEvents(base.task.id),
  };
}

test("a task asks for the page with the same card, waits, and may write once it is accepted", async () => {
  const value = await setup();
  value.steps("browser_snapshot", "browser_fill_field", "request_write_access");
  await value.runner.start(value.task.id);
  assert.equal(value.seen[0], undefined);
  assert.match(value.seen[1] ?? "", /request_write_access/u, "the refusal names the way out");
  assert.equal(value.seen[2], undefined);
  const card = value.card()!;
  assert.deepEqual(card.preview.summary, [
    { label: "要做什么", value: "填写申请表" },
    { label: "哪个网站", value: "https://jobs.example" },
    { label: "页面标题", value: "后端工程师申请" },
  ]);
  assert.equal(card.taskId, value.task.id);
  assert.equal((await value.services.tasks.get(value.task.id)).waiting?.reason, "approval");

  await value.approvals.resolve(card.id, { type: "accept" });
  value.seen.length = 0;
  value.steps("browser_snapshot", "browser_fill_field", "browser_fill_field", "browser_click_element");
  await value.wake();
  assert.deepEqual(value.seen, [undefined, undefined, undefined, undefined]);
});

test("a task that may not work alone goes on after its card was accepted, but not when a site wakes it", async () => {
  const value = await setup({ unattended: false });
  value.steps("browser_snapshot", "request_write_access");
  await value.runner.start(value.task.id);
  await value.approvals.resolve(value.card()!.id, { type: "accept" });
  value.seen.length = 0;
  value.steps("browser_snapshot", "browser_fill_field");
  await value.wake();
  assert.deepEqual(value.seen, [undefined, undefined], "it asked for the same thing for ever");

  const alone = await setup({ unattended: false });
  alone.steps("browser_snapshot");
  await alone.runner.start(alone.task.id);
  await alone.services.events.enqueue({
    taskId: alone.task.id, source: "browser", type: "browser.page_changed", trust: "external_untrusted",
    occurredAt: new Date().toISOString(), dedupeKey: "page-1", payloadRef: null, payloadHash: "0".repeat(64),
  });
  alone.seen.length = 0;
  alone.steps("browser_snapshot");
  await alone.runner.resumeFromEvents(alone.task.id, "environment_event", ["waiting", "paused", "running"]);
  assert.match(alone.seen[0] ?? "", /无人值守|unattended/u);
});

test("the permission is for that tab, that site and one run", async () => {
  const value = await setup();
  value.steps("browser_snapshot", "request_write_access");
  await value.runner.start(value.task.id);
  await value.approvals.resolve(value.card()!.id, { type: "accept" });
  value.during(async () => {
    value.seen.push(await value.use("browser_snapshot"), await value.use("browser_fill_field"));
    value.goTo({ id: "tab-2" });
    value.seen.push(await value.use("browser_snapshot"), await value.use("browser_fill_field"));
    value.goTo({ id: "tab-1", url: "https://careers.jobs.example/apply" });
    value.seen.push(await value.use("browser_snapshot"), await value.use("browser_fill_field"));
    value.goTo({ url: APPLY });
  });
  value.seen.length = 0;
  await value.wake();
  const refused = value.seen.map(Boolean);
  assert.deepEqual(refused, [false, false, false, true, false, true]);

  value.seen.length = 0;
  value.steps("browser_snapshot", "browser_fill_field");
  await value.runner.resumeFromEvents(value.task.id, "user");
  assert.match(value.seen[1] ?? "", /request_write_access/u, "nothing carries over to the next run");
});

test("another accepted confirmation, such as saving the job, does not open the page", async () => {
  const value = await setup();
  let id = "";
  value.during(async () => {
    id = (await value.approvals.request({
      actionType: "test.approval", scopeKey: "jd", risk: "write", title: "保存岗位",
      description: "保存岗位", preview: { summary: [] },
    }, {})).id;
  });
  await value.runner.start(value.task.id);
  await value.approvals.resolve(id, { type: "accept" });
  value.steps("browser_snapshot", "browser_fill_field");
  await value.wake();
  assert.match(value.seen[1] ?? "", /request_write_access/u);
});

test("after 拒绝 the task may not ask again until the user continues it", async () => {
  const value = await setup();
  value.steps("browser_snapshot", "request_write_access");
  await value.runner.start(value.task.id);
  await value.approvals.resolve(value.card()!.id, { type: "reject" });
  assert.deepEqual(await value.pendingTypes(), ["approval.rejected"]);
  value.seen.length = 0;
  value.steps("browser_snapshot", "browser_fill_field", "request_write_access");
  await value.wake();
  assert.ok(value.seen[1]);
  assert.match(value.seen[2] ?? "", /没有允许/u);
  assert.equal(value.card(), undefined, "no second card");

  value.seen.length = 0;
  value.steps("browser_snapshot", "request_write_access");
  await value.runner.resumeFromEvents(value.task.id, "user");
  assert.deepEqual(value.seen, [undefined, undefined]);
  assert.ok(value.card());
});

test("a card that can no longer be carried out wakes the task instead of leaving it waiting", async () => {
  for (const answer of ["accept", "custom"] as const) {
    const value = await setup();
    value.steps("browser_snapshot", "request_write_access");
    await value.runner.start(value.task.id);
    if (answer === "accept") value.goTo({ id: "tab-9" });
    await value.approvals.resolve(value.card()!.id,
      answer === "accept" ? { type: "accept" } : { type: "custom", text: "先别填薪资" });
    assert.equal(value.granted.length, 0);
    value.seen.length = 0;
    value.steps("browser_snapshot", "browser_fill_field");
    await new AgentTaskScheduler(value.services, value.runner).tick();
    assert.equal(value.stages.length, 2, answer);
    assert.equal(value.stages[1], "observe", answer);
    assert.ok(value.seen[1], answer);
  }
});

test("a task sees the tool only if the user granted page writing, and never the chat-only review", () => {
  const tools = applyToolCapabilities(["request_write_access", "browser_start_review", "browser_snapshot"]
    .map((name) => ({ name, label: name, description: "", parameters: {} as never,
      execute: async () => ({ content: [], details: {} }) })));
  const visible = (allowedActions: string[]) => toolsForConversationRun(
    tools, { capabilityProfile: "browser_enhance", allowedActions }, "browser").map((tool) => tool.name);
  assert.deepEqual(visible(["browser.read", "browser.write", "browser.review"]),
    ["request_write_access", "browser_snapshot"]);
  assert.deepEqual(visible(["browser.read"]), ["browser_snapshot"]);
});
