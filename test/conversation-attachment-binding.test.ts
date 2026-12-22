import assert from "node:assert/strict";
import test from "node:test";

import {
  attachFile, contextFor, conversationRuntime, ConversationSelectedFiles, fauxAgent,
  newConversationStore, removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";

// An attachment card belongs to the message the user sent it with, whatever the
// host adds to the run afterwards and however the run ends.
test.after(removeConversationRunFiles);

const names = (messages: Array<{ role: string; attachments?: Array<{ filename: string }> }>) =>
  messages.filter((message) => message.role === "user")
    .map((message) => (message.attachments ?? []).map((item) => item.filename));

async function attachedConversation(filename: string) {
  const store = newConversationStore();
  const { id } = await store.create();
  const selectedFiles = new ConversationSelectedFiles();
  await attachFile(selectedFiles, id, filename);
  return { store, id, selectedFiles };
}

test("a hidden host follow-up does not take the attachment from the user's message", async () => {
  const { store, id, selectedFiles } = await attachedConversation("经历材料.txt");
  let followUps = 0;
  const { agent } = fauxAgent([reply("先看一下附件。"), reply("已根据附件整理完毕。")], {
    automaticFollowUp: () => (followUps++ === 0 ? "继续完成简历生成" : undefined),
  });
  const runtime = conversationRuntime(() => contextFor(agent), store, { selectedFiles });

  const detail = await runtime.prompt({ conversationId: id, text: "把附件里的经历整理进简历" });

  assert.equal(followUps, 2);
  assert.deepEqual(names(detail.messages), [["经历材料.txt"]]);
  assert.deepEqual(names((await store.get(id)).messages), [["经历材料.txt"]]);
});

test("a failed run keeps the attachment on the message that carried it", async () => {
  const { store, id, selectedFiles } = await attachedConversation("旧简历.md");
  const { agent } = fauxAgent([
    reply("", { stopReason: "error", errorMessage: "401 invalid api key" }),
    reply("已经读完。"),
  ]);
  const runtime = conversationRuntime(() => contextFor(agent), store, { selectedFiles });

  await assert.rejects(runtime.prompt({ conversationId: id, text: "读一下附件" }), /401/u);
  assert.deepEqual(names((await store.get(id)).messages), [["旧简历.md"]]);

  selectedFiles.release(id);
  const detail = await runtime.prompt({ conversationId: id, text: "再试一次" });
  assert.deepEqual(names(detail.messages), [["旧简历.md"], []]);
});
