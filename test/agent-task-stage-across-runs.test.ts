import assert from "node:assert/strict";
import test from "node:test";
import type { BeforeToolCallContext } from "@earendil-works/pi-agent-core";

import { createRepetitionGuard } from "../src/agent/repetition-guard.js";
import { wrapInternalPrompt } from "../src/agent/internal-prompt.js";
import { AgentTaskRunner } from "../src/agent-task/agent-task-runner.js";
import { ManagedTaskPolicyHooks } from "../src/agent-task/managed-task-policy-hooks.js";
import type { BrowserAgentController } from "../src/browser/agent-control-types.js";
import { applyToolCapabilities } from "../src/tools/tool-capabilities.js";
import { acceptPageCard } from "./support/page-card.js";
import { taskHarness } from "./support/task-harness.js";

const URL_ = "https://jobs.example/apply";

async function askThen(value: Awaited<ReturnType<typeof taskHarness>>, decision: "accept" | "reject") {
  let id = "";
  value.during(async () => {
    id = (await value.approvals.request({
      actionType: "test.approval", scopeKey: "jd", risk: "write", title: "保存岗位",
      description: "保存岗位", preview: { summary: [] },
    }, {})).id;
  });
  await value.runner.start(value.task.id);
  await value.approvals.resolve(id, { type: decision });
  value.during(async () => undefined);
}

test("the run that an accepted confirmation wakes may go on to acting", async () => {
  const accepted = await taskHarness();
  await askThen(accepted, "accept");
  await accepted.runner.resumeFromEvents(accepted.task.id);
  assert.deepEqual(accepted.stages, ["observe", "approved_action"]);
});

test("a rejected confirmation, or 继续 without one, opens nothing", async () => {
  const rejected = await taskHarness();
  await askThen(rejected, "reject");
  await rejected.runner.resumeFromEvents(rejected.task.id);
  await rejected.runner.resumeFromEvents(rejected.task.id, "user");
  assert.deepEqual(rejected.stages, ["observe", "observe", "observe"]);

  const used = await taskHarness();
  await askThen(used, "accept");
  await used.runner.resumeFromEvents(used.task.id);
  await used.runner.resumeFromEvents(used.task.id, "user");
  assert.deepEqual(used.stages, ["observe", "approved_action", "observe"], "one confirmation, one run");
});

test("a form has more than one field: filling the first does not end the filling", async () => {
  const value = await taskHarness();
  await askThen(value, "accept");
  const page = { id: "tab", url: URL_, title: "Apply" };
  const tools = applyToolCapabilities(["browser_snapshot", "browser_fill_field"].map((name) => ({
    name, label: name, description: "", parameters: {} as never,
    execute: async () => ({ content: [], details: {} }),
  })));
  const hooks = new ManagedTaskPolicyHooks({
    conversationId: "conversation", services: value.services, tools, sitePolicyAllows: () => true,
    browser: { getActiveTab: () => page, listTabs: () => [page] } as unknown as BrowserAgentController,
  });
  const results: Array<string | undefined> = [];
  const run = async (name: string, id: string, details: unknown = {}) => {
    const toolCall = { type: "toolCall" as const, name, id, arguments: {} };
    const assistantMessage = { content: [toolCall] } as never;
    const blocked = await hooks.beforeToolCall({ toolCall, args: {}, assistantMessage, context: {} as never });
    results.push(blocked?.reason);
    if (!blocked) await hooks.afterToolCall({
      toolCall, args: {}, assistantMessage, context: {} as never, isError: false,
      result: { content: [], details },
    });
  };
  acceptPageCard(value.services, value.task.id, page.id, page.url);
  value.during(async () => {
    await run("browser_snapshot", "1", { tab: page });
    await run("browser_fill_field", "2");
    await run("browser_fill_field", "3");
  });
  await value.runner.resumeFromEvents(value.task.id);
  assert.deepEqual(results, [undefined, undefined, undefined]);
});

test("a run that just stops says so instead of only 失败", async () => {
  const value = await taskHarness();
  value.during(async () => { throw new Error("模型连接失败"); });
  await assert.rejects(value.runner.start(value.task.id));
  assert.equal(await value.services.tasks.lastReport(value.task.id), "模型连接失败");

  const silent = await taskHarness();
  const runner = new AgentTaskRunner(silent.services, {
    prompt: async () => undefined, cancel: () => undefined, revokeBrowserAccess: () => undefined,
  });
  assert.equal((await runner.start(silent.task.id)).status, "failed");
  assert.match(await silent.services.tasks.lastReport(silent.task.id) ?? "", /没有说明结果/u);
});

test("a new task run may read its resume again; a continuation of the same turn may not", async () => {
  const guard = createRepetitionGuard();
  const read = (messages: unknown[], id: string) => guard({
    toolCall: { type: "toolCall", name: "get_resume", id, arguments: { resumeId: "r" } },
    args: { resumeId: "r" }, assistantMessage: { content: [] }, context: { messages },
  } as unknown as BeforeToolCallContext);
  const user = (content: string, timestamp: number) => ({ role: "user", content, timestamp });
  const start = user(wrapInternalPrompt("<coolto_agent_task_start />\nrun 1"), 1);
  const again = user(wrapInternalPrompt("<coolto_environment_events />\nrun 2"), 2);
  assert.equal(await read([start], "1"), undefined);
  assert.equal((await read([start], "2"))?.block, true);
  assert.equal(await read([start, again], "3"), undefined);
  assert.equal((await read([start, again, user(wrapInternalPrompt("继续"), 3)], "4"))?.block, true);
});
