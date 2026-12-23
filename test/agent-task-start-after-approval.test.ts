import assert from "node:assert/strict";
import test from "node:test";

import { ApprovalResultRecorder } from "../src/desktop/main/conversation-artifact-approval-result.js";
import type { ApprovalResultArtifact, DesktopAgentEvent } from "../src/desktop/shared/types.js";
import { installChatApi } from "./support/chat-session-harness.js";

installChatApi();
const { startApprovedAgentTask } = await import(
  new URL("../src/desktop/renderer/src/chat/start-approved-agent-task.ts", import.meta.url).href);

const card = (goal: string) => ({ createdAt: "2026-12-23T10:00:00.000Z", preview: { summary: [{ label: "目标", value: goal }] } });
const task = (id: string, conversationId: string, goal: string, createdAt: string, status = "queued") =>
  ({ id, conversationId, goal, createdAt, status });

function api(tasks: object[], start: (id: string) => Promise<unknown>) {
  const opened: string[] = [];
  return { opened, value: {
    agentTasks: { list: async () => tasks, start },
    conversations: { get: async (id: string) => { opened.push(id); return { id }; } },
  } };
}

test("the task that got its own chat starts, and the chat with the card does not wait for it", async () => {
  const started: string[] = [];
  const { value, opened } = api([
    // The first task of this chat still waits for its own first run.
    task("first", "chat", "One", "2026-12-23T09:00:00.000Z"),
    task("second", "own-chat", "Two", "2026-12-23T10:00:01.000Z"),
  ], (id) => { started.push(id); return new Promise(() => undefined); });
  await startApprovedAgentTask(value as never, "chat", card("Two") as never, () => undefined);
  assert.deepEqual(started, ["second"]);
  assert.deepEqual(opened, ["chat"]);
});

test("a task in the chat of its card is waited for, as before", async () => {
  let finished = false;
  const { value } = api([task("only", "chat", "One", "2026-12-23T10:00:01.000Z")],
    async () => { await new Promise((done) => setTimeout(done, 5)); finished = true; });
  await startApprovedAgentTask(value as never, "chat", card("One") as never, () => undefined);
  assert.equal(finished, true);
});

test("a task that could not start in its own chat says so", async () => {
  const errors: unknown[] = [];
  const { value } = api([task("second", "own-chat", "Two", "2026-12-23T10:00:01.000Z")],
    async () => { throw new Error("可见浏览器未能打开"); });
  await startApprovedAgentTask(value as never, "chat", card("Two") as never, (error: unknown) => errors.push(error));
  await new Promise((done) => setImmediate(done));
  assert.equal(errors.length, 1);
});

test("the chat with the card says where the task went, only when it went somewhere else", async () => {
  const saved: ApprovalResultArtifact[] = [];
  const recorder = new ApprovalResultRecorder(async (_id, result) => { saved.push(result); }, async () => undefined);
  const accept = async (id: string, details: object) => {
    await recorder.record("chat", { type: "approval.required", request: { id, title: "t", actionType: "agent_task.provision" } } as DesktopAgentEvent);
    await recorder.record("chat", { type: "approval.completed", requestId: id, summary: "text", details } as DesktopAgentEvent);
  };
  await accept("here", { taskId: "1" });
  assert.equal(saved.length, 0);
  await accept("elsewhere", { taskId: "2", ownChat: true });
  assert.deepEqual(saved.map((item) => item.text), ["text"]);
});
