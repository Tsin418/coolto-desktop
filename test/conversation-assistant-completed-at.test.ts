import assert from "node:assert/strict";
import test from "node:test";

import {
  contextFor, conversationRuntime, fauxAgent, newConversationStore, removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";

// ChatMessage shows its copy button and "结束于" only when completedAt is set. The
// time was saved with every run but never returned, so neither ever appeared.
test.after(removeConversationRunFiles);

test("a finished reply carries its completion time, also after a restart", async () => {
  const { agent } = fauxAgent([reply("好的")]);
  const store = newConversationStore();
  const { id } = await store.create();
  const started = Date.now();
  const detail = await conversationRuntime(() => contextFor(agent), store)
    .prompt({ conversationId: id, text: "你好" });
  const completedAt = detail.messages.at(-1)?.completedAt;
  assert.ok(completedAt && Date.parse(completedAt) >= started, `completedAt: ${completedAt}`);
  assert.equal((await newConversationStore().get(id)).messages.at(-1)?.completedAt, completedAt);
  assert.equal(detail.messages[0]?.completedAt, undefined);
});
