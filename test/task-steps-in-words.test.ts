import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";

import { ALLOWED_ACTIONS } from "../src/desktop/main/agent-task/agent-task-proposal-input.js";
import { createToolRegistry, type ToolRegistryDependencies } from "../src/tools/registry.js";
import { applyToolCapabilities, requireToolCapability } from "../src/tools/tool-capabilities.js";
import { mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

// Renderer modules use bundler resolution; a non-literal specifier keeps them out of the Node tsc program.
const folder = "../src/desktop/renderer/src/agent-tasks";
const { toolLabel } = (await import(`${folder}/agent-task-labels.js`)) as { toolLabel(tool: string): string };
type Step = { id: string; kind: string; title: string; detail: string; status: string; errorCode: string | null; occurredAt: string };
const { stepRows } = (await import(`${folder}/step-rows.js`)) as { stepRows(steps: Step[]): Array<{ step: Step; count: number }> };
const { taskOfChat } = (await import(`${folder}/task-of-chat.js`)) as {
  taskOfChat(api: unknown, conversationId: string): Promise<string | null>;
};

/** Stands for any service: a tool is only built here, never run. */
const service: unknown = new Proxy(function anything() { /* never called for its result */ }, {
  get: (_target, key) => key === "then" || typeof key === "symbol" ? undefined : service,
  apply: () => service,
});
const everything = new Proxy({}, {
  get: (_target, key) => key === "conversationId" ? "chat" : key === "agentOrchestrated" ? undefined : service,
  has: () => true,
}) as ToolRegistryDependencies;

// A search showed ten times 其他操作: once for every job it had rated.
test("every step a task leaves behind is named", () => {
  const steps = applyToolCapabilities(createToolRegistry(everything)).filter((tool) => {
    const { evidence, requiredScopes } = requireToolCapability(tool);
    return evidence !== "none" && requiredScopes.every((scope) => ALLOWED_ACTIONS.has(scope));
  }).map(({ name }) => name);
  assert.ok(steps.includes("record_job_lead_evaluation") && steps.length > 20, steps.join(", "));
  assert.deepEqual(steps.filter((name) => toolLabel(name) === "其他操作"), []);
});

test("the same step many times in a row is one line that counts", () => {
  const step = (id: string, title: string, more: Partial<Step> = {}): Step => ({
    id, kind: "receipt", title, detail: "", status: "succeeded", errorCode: null, occurredAt: `2026-12-24T09:00:0${id}.000Z`, ...more });
  const rows = stepRows([
    step("5", "record_job_lead_evaluation"), step("4", "record_job_lead_evaluation"),
    step("3", "record_job_lead_evaluation", { status: "failed", errorCode: "tool_error" }),
    step("2", "fetch_job_source"), step("1", "record_job_lead_evaluation"),
  ]);
  assert.deepEqual(rows.map(({ step: { id }, count }) => [id, count]), [["5", 2], ["3", 1], ["2", 1], ["1", 1]],
    "newest first; one that failed is never hidden among the others");
});

test("the chat a task works in leads to that task", async () => {
  const list = async () => [{ id: "new", conversationId: "chat-2" }, { id: "again", conversationId: "chat-1" }, { id: "first", conversationId: "chat-1" }];
  assert.equal(await taskOfChat({ agentTasks: { list } }, "chat-1"), "again", "the newest one of a task that was started over");
  assert.equal(await taskOfChat({ agentTasks: { list } }, "chat-9"), null, "deleted");
});

// It greeted people with 先建立你的专属经历仓库, as if nothing had ever happened in it.
test("the chat of a task says what it is for and opens the task; a deleted one says so", async () => {
  const windowBefore = (globalThis as any).window;
  let tasks = [{ id: "task-1", conversationId: "chat-1" }];
  (globalThis as any).window = { coolto: { agentTasks: { list: async () => tasks } } };
  try {
    registerSfc(["TaskChatNote"]);
    const { default: TaskChatNote } = await import(pathToFileURL(
      `${process.cwd()}/src/desktop/renderer/src/agent-tasks/TaskChatNote.vue`).href);
    const opened: string[] = [];
    const show = async () => {
      const mounted = mountSfc(TaskChatNote, { conversationId: "chat-1", onOpen: (id: string) => opened.push(id) });
      await settle();
      return mounted;
    };
    const { root, unmount } = await show();
    assert.match(root.text, /后台任务用的对话/u);
    root.byTag("button")[0]!.props.onClick();
    assert.deepEqual(opened, ["task-1"]);
    unmount();
    tasks = [];
    const after = await show();
    assert.match(after.root.text, /已经删除/u);
    assert.equal(after.root.byTag("button").length, 0);
    after.unmount();
  } finally { (globalThis as any).window = windowBefore; }
});
