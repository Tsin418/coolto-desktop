import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  contextFor, ConversationSelectedFiles, conversationRuntime, fauxAgent, newConversationStore,
  removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";

test.after(removeConversationRunFiles);
const { registerConversationAgentIpc } = await import("../src/desktop/main/conversation-agent-ipc.js");

// A message may wait for the answer in another chat, but its file was refused there.
test("a file can be added to one chat while another one answers, not to the one that answers", async () => {
  const folder = await mkdtemp(join(tmpdir(), "coolto-attach-"));
  const store = newConversationStore();
  const entered = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<void>();
  const { agent } = fauxAgent([async () => { entered.resolve(); await answer.promise; return reply("答完了")(); }]);
  const selectedFiles = new ConversationSelectedFiles();
  const runtime = conversationRuntime(() => contextFor(agent), store, { selectedFiles });
  const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
  registerConversationAgentIpc(
    { handle: (channel: string, handler: never) => handlers.set(channel, handler) } as never,
    {} as never,
    async () => ({ conversations: store, agent: runtime, selectedFiles }) as never,
    {} as never,
  );
  const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args);
  try {
    const path = join(folder, "简历.txt");
    await writeFile(path, "负责订单系统。", "utf8");
    const answering = (await store.create()).id;
    const other = (await store.create()).id;
    const running = runtime.prompt({ conversationId: answering, text: "第一个问题" });
    await entered.promise;

    const added = await call("attachments:capture-file", other, path) as { id: string };
    assert.deepEqual(selectedFiles.list(other).map(({ filename }) => filename), ["简历.txt"]);
    await call("attachments:remove", { conversationId: other, fileId: added.id });
    assert.deepEqual(selectedFiles.list(other), []);
    await assert.rejects(call("attachments:capture-file", answering, path), /回答生成期间不能更换附件/u);

    answer.resolve();
    await running;
    await call("attachments:capture-file", answering, path);
    assert.equal(selectedFiles.list(answering).length, 1);
  } finally {
    answer.resolve();
    await rm(folder, { recursive: true, force: true, maxRetries: 5 });
  }
});
