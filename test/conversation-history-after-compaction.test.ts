import assert from "node:assert/strict";
import test from "node:test";

import {
  contextFor, conversationRuntime, fauxAgent, newConversationStore, removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";
import { smallWindow } from "./support/small-window-model.js";

// Context compaction shortens what the model reads. The user's own chat history,
// its cards and its title must not shrink with it.
test.after(removeConversationRunFiles);

const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
const assistant = (text: string, timestamp: number) => ({
  role: "assistant", content: [{ type: "text", text }], api: "faux", provider: "faux", model: "faux",
  usage, stopReason: "stop", timestamp,
});
const start = Date.now() - 1_000_000;
const padding = "x".repeat(12_000);
/** Eight turns, more than the 16,000 tokens that the window leaves for them. */
const turns = Array.from({ length: 8 }, (_, index) => [
  { role: "user", content: `问题${index} ${padding}`, timestamp: start + index * 1000 },
  assistant(`回答${index}`, start + index * 1000 + 500),
]).flat();
const heads = (messages: Array<{ content: string }>) => messages.map((message) => message.content.split(" ")[0]);
const expected = turns.map((message) => heads([{
  content: typeof message.content === "string" ? message.content : message.content[0]!.text,
}])[0]);

function compactingRuntime(store: ReturnType<typeof newConversationStore>, replies: string[]) {
  const { faux, agent } = fauxAgent(replies.map((text) => reply(text)));
  const summaries = { count: 0 };
  const models = { completeSimple: async () => assistant(`SUMMARY ${++summaries.count}`, Date.now()) };
  const runtime = conversationRuntime(
    () => contextFor(agent, { compaction: { models, model: smallWindow(faux.getModel(), agent) } }),
    store,
  );
  return { agent, runtime, summaries };
}

test("compaction keeps the whole visible history, across restarts and repeats", async () => {
  const store = newConversationStore();
  const { id } = await store.create();
  await store.addResumeArtifact(id, {
    artifactId: "resume-1", checkpointId: null, title: "简历", createdAt: new Date(start + 100).toISOString(),
  });
  const before = await store.saveMessages(id, turns as never);

  const first = compactingRuntime(store, ["第一次回复", "第二次回复"]);
  const detail = await first.runtime.prompt({ conversationId: id, text: "继续优化" });

  assert.equal(first.summaries.count, 1);
  const context = first.agent.getMessages();
  assert.equal(context[0]?.role, "compactionSummary");
  assert.ok(context.length < turns.length, "the model context was not compacted");
  assert.deepEqual(heads(detail.messages), [...expected, "继续优化", "第一次回复"]);
  assert.deepEqual(detail.messages.slice(0, turns.length).map((message) => message.id),
    before.messages.map((message) => message.id), "message ids moved, so cards lose their message");
  assert.equal(detail.title, before.title);
  assert.equal(detail.messageCount, turns.length + 2);

  const second = await first.runtime.prompt({ conversationId: id, text: "再短一点" });
  assert.deepEqual(heads(second.messages),
    [...expected, "继续优化", "第一次回复", "再短一点", "第二次回复"], "history was dropped or repeated");

  // Restart: the model resumes from the compacted context, the user sees it all.
  const reopened = newConversationStore();
  assert.equal((await reopened.loadMessages(id))[0]?.role, "compactionSummary");
  assert.deepEqual(heads((await reopened.get(id)).messages), heads(second.messages));

  // A later compaction summarises again and archives only what is newly dropped.
  const grown = Array.from({ length: 6 }, (_, index) => [
    { role: "user", content: `追问${index} ${padding}`, timestamp: Date.now() + index * 1000 },
    assistant(`答复${index}`, Date.now() + index * 1000 + 500),
  ]).flat();
  await reopened.saveMessages(id, [...await reopened.loadMessages(id), ...grown] as never);
  const visible = heads((await reopened.get(id)).messages);
  const again = compactingRuntime(reopened, ["第三次回复"]);
  const final = await again.runtime.prompt({ conversationId: id, text: "最后确认" });
  assert.equal(again.summaries.count, 1);
  assert.deepEqual(heads(final.messages), [...visible, "最后确认", "第三次回复"]);
});

test("clearing a conversation also clears its compacted history", async () => {
  const store = newConversationStore();
  const { id } = await store.create();
  await store.saveMessages(id, turns as never);
  const { runtime } = compactingRuntime(store, ["好的"]);
  await runtime.prompt({ conversationId: id, text: "继续" });
  assert.deepEqual((await store.saveMessages(id, [])).messages, []);
});
