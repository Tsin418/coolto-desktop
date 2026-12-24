import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

import type { ConversationDetail, ConversationSummary } from "../src/desktop/shared/types.js";
import { mountComposable, settle } from "./support/renderer-mount.js";

// The chat session pulls in renderer modules that import `@desktop/*` at runtime.
const shared = new URL("../src/desktop/shared/", import.meta.url).href;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@desktop/")) {
    return next(${JSON.stringify(shared)} + specifier.slice("@desktop/".length) + ".ts", context);
  }
  return next(specifier, context);
}`)}`);

type Listener = (conversationId: string, event: unknown) => void;
const listeners = new Set<Listener>();
const gates = new Map<string, Array<{ resolve(): void; reject(cause: Error): void }>>();
const calls: string[] = [];

function detail(id: string): ConversationDetail {
  return { id, title: id, messages: [] } as unknown as ConversationDetail;
}
/** Each IPC answer waits until the test releases it, oldest first per key. */
function gated<T>(key: string, value: () => T): Promise<T> {
  calls.push(key);
  return new Promise((resolve, reject) => {
    gates.set(key, [...gates.get(key) ?? [], { resolve: () => resolve(value()), reject }]);
  });
}
function release(key: string, cause?: Error): void {
  const next = gates.get(key)?.shift();
  assert.ok(next, `no pending call for ${key}`);
  if (cause) next.reject(cause);
  else next.resolve();
}
function emit(conversationId: string, event: unknown): void {
  for (const listener of listeners) listener(conversationId, event);
}

const summaries = ["A", "B"].map((id) => ({
  id, title: id, messageCount: 1, updatedAt: "2026-01-01T00:00:00.000Z",
})) as unknown as ConversationSummary[];
const api = {
  conversations: {
    list: async () => summaries,
    get: (id: string) => gated(`get:${id}`, () => detail(id)),
    create: async () => detail("new"),
    delete: async (id: string) => { calls.push(`delete:${id}`); },
  },
  agent: {
    onEvent: (listener: Listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    prompt: (input: { conversationId: string }) =>
      gated(`prompt:${input.conversationId}`, () => detail(input.conversationId)),
    resolveApproval: (input: { conversationId: string; requestId: string }) =>
      gated(`approve:${input.conversationId}:${input.requestId}`, () => detail(input.conversationId)),
    cancel: async () => undefined,
  },
  // Not open yet: each test loads the conversations it needs itself.
  data: { recovery: { check: async () => ({ problem: "unknown" }) } },
};
(globalThis as unknown as { window: unknown }).window = { coolto: api };

interface ChatSession {
  current: { value: ConversationDetail | undefined };
  running: { value: boolean };
  runError: { value: string | undefined };
  toolRuns: { value: Array<{ status: string }> };
  pendingApproval: { value: { id: string } | undefined };
  dialog: { value: unknown };
  selectConversation(id: string): Promise<void>;
  send(text: string): Promise<void>;
  resolveApproval(decision: { type: "accept" }): Promise<void>;
  openDialog(mode: "rename" | "delete", conversation: ConversationSummary): void;
  confirmDialog(value?: string): Promise<void>;
}
// Renderer modules use bundler resolution; a non-literal specifier keeps them
// out of the Node tsc program while tsx still loads the real composable.
const sessionModule = "../src/desktop/renderer/src/chat/use-chat-session.js";
const { useChatSession } = (await import(sessionModule)) as {
  useChatSession(workspace: unknown): ChatSession;
};

const mounted: Array<() => void> = [];
test.afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  gates.clear();
  calls.length = 0;
});

async function sessionOn(id?: string): Promise<ChatSession> {
  const workspace = { loadDrafts: async () => undefined, refreshActive: async () => undefined, clear: () => undefined };
  const view = mountComposable(() => useChatSession(workspace));
  mounted.push(view.unmount);
  await settle(); // the start ends without open data and clears the chat
  // A start that ends without open data clears the chat, so it has to be over first.
  await settle();
  if (id) {
    const selecting = view.result.selectConversation(id);
    release(`get:${id}`);
    await selecting;
  }
  return view.result;
}

test("a slower earlier conversation load does not override the later click", async () => {
  const chat = await sessionOn();
  const first = chat.selectConversation("A");
  const second = chat.selectConversation("B");
  release("get:B");
  await second;
  release("get:A");
  await first;
  assert.equal(chat.current.value?.id, "B", "the user clicked B last, but A is shown");
});

test("clicking back to the shown conversation cancels a slower pending switch", async () => {
  const chat = await sessionOn("A");
  const away = chat.selectConversation("B");
  await chat.selectConversation("A");
  release("get:B");
  await away;
  assert.equal(chat.current.value?.id, "A");
});

test("a prompt answer landing after run.completed does not pull the user back", async () => {
  const chat = await sessionOn("A");
  const sending = chat.send("hello");
  await settle();
  emit("A", { type: "run.completed" }); // agent_end reaches the renderer before prompt() resolves
  assert.equal(chat.running.value, false);
  const selectB = chat.selectConversation("B");
  release("get:B");
  await selectB;
  release("prompt:A");
  await sending;
  assert.equal(chat.current.value?.id, "B", "the answer for A replaced the selected conversation B");
});

test("a late prompt failure is not shown on the conversation the user moved to", async () => {
  const chat = await sessionOn("A");
  const sending = chat.send("hello");
  await settle();
  emit("A", { type: "run.completed" });
  const selectB = chat.selectConversation("B");
  release("get:B");
  await selectB;
  release("prompt:A", new Error("final save failed"));
  await sending;
  assert.equal(chat.current.value?.id, "B");
  assert.equal(chat.runError.value, undefined, "A's error appeared on conversation B");
});

test("B's approval card is resolved against B, never against A", async () => {
  const chat = await sessionOn("A");
  emit("B", { type: "approval.required", request: { id: "req-B", actionType: "jd.save" } });
  const sending = chat.send("hello");
  await settle();
  emit("A", { type: "run.completed" });
  const selectB = chat.selectConversation("B");
  release("get:B");
  await selectB;
  release("prompt:A");
  await sending;
  assert.equal(chat.pendingApproval.value?.id, "req-B");
  const approving = chat.resolveApproval({ type: "accept" });
  assert.ok(calls.includes("approve:B:req-B"), `approval sent as ${calls.at(-1)}`);
  release("approve:B:req-B");
  await approving;
  assert.equal(chat.current.value?.id, "B");
});

test("an approval answer landing after a switch does not pull the user back", async () => {
  const chat = await sessionOn("A");
  emit("A", { type: "approval.required", request: { id: "req-A", actionType: "jd.save" } });
  const approving = chat.resolveApproval({ type: "accept" });
  const selectB = chat.selectConversation("B"); // resolveApproval never sets `running`
  release("get:B");
  await selectB;
  release("approve:A:req-A");
  await approving;
  assert.equal(chat.current.value?.id, "B", "the approval answer for A replaced conversation B");
});

test("the running conversation cannot be deleted, so its run error stays visible", { timeout: 5_000 }, async () => {
  const chat = await sessionOn("A");
  const sending = chat.send("hello");
  await settle();
  assert.equal(chat.running.value, true);
  chat.openDialog("delete", summaries[0]!); // the sidebar menu stays enabled while generating
  await chat.confirmDialog();
  assert.ok(!calls.includes("delete:A"), "the running conversation was deleted");
  assert.equal(chat.current.value?.id, "A", "no conversation is selected");
  release("prompt:A", new Error("run failed"));
  await sending;
  assert.equal(chat.runError.value, "run failed", "the run error was hidden");
  assert.equal(chat.running.value, false);
});

test("the conversation stays undeletable until its prompt IPC settles", { timeout: 5_000 }, async () => {
  const chat = await sessionOn("A");
  const sending = chat.send("hello");
  await settle();
  emit("A", { type: "run.completed" }); // running is false, the final save is still in flight
  chat.openDialog("delete", summaries[0]!);
  await chat.confirmDialog();
  assert.ok(!calls.includes("delete:A"), "the conversation was deleted mid-save");
  release("prompt:A");
  await sending;
  chat.openDialog("delete", summaries[0]!);
  const confirming = chat.confirmDialog();
  await settle();
  assert.ok(calls.includes("delete:A"), "an idle conversation can no longer be deleted");
  release("get:A"); // the stub list still names A, so it is reopened as the next conversation
  await confirming;
});

// A guard stopped the run, but the resume was already finished, so the host answered normally.
// "本次任务未完成" stayed on screen under "当前简历已全部达标".
test("an answer takes back the failure that was shown while the run was still going", async () => {
  const chat = await sessionOn("A");
  const sending = chat.send("hi");
  emit("A", { type: "run.failed", message: "连续操作返回了相同结果，自动处理已停止；本次任务未完成。" });
  assert.match(chat.runError.value ?? "", /未完成/u);
  release("prompt:A");
  await sending;
  assert.equal(chat.runError.value, undefined);
});

// The host refused what a step wrote, so that step never reported its end and its line kept turning.
for (const reported of [true, false]) {
  test(`a step ends with its failed run (${reported ? "event" : "answer"})`, async () => {
    const chat = await sessionOn("A");
    const sending = chat.send("继续排版");
    emit("A", { type: "tool.started", callId: "c1", name: "apply_resume_content", arguments: {} });
    assert.equal(chat.toolRuns.value[0]?.status, "running");
    if (reported) emit("A", { type: "run.failed", message: "你刚才改过这份简历" });
    else release("prompt:A", new Error("你刚才改过这份简历"));
    await settle();
    assert.equal(chat.toolRuns.value[0]?.status, "error");
    if (reported) release("prompt:A", new Error("你刚才改过这份简历"));
    await sending;
    assert.match(chat.runError.value ?? "", /你刚才改过这份简历/u);
  });
}
