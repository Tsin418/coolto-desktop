import assert from "node:assert/strict";
import test from "node:test";

import {
  contextFor, conversationRuntime, ConversationSelectedFiles, fauxAgent, fauxAssistantMessage,
  newConversationStore, removeConversationRunFiles,
} from "./support/conversation-run-harness.js";

// The renderer only knows about runs it started. A scheduled Agent task runs a
// conversation from the main process, so main itself must refuse the delete.
test.after(removeConversationRunFiles);

const { registerConversationAgentIpc } = await import("../src/desktop/main/conversation-agent-ipc.js");

function deleteHarness(options: { blockContextLoad?: boolean } = {}) {
  const entered = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  const wait = async () => { entered.resolve(); await gate.promise; };
  const { faux, agent } = fauxAgent([async () => {
    if (!options.blockContextLoad) await wait();
    return fauxAssistantMessage("任务完成");
  }]);
  const store = newConversationStore();
  const selectedFiles = new ConversationSelectedFiles();
  const runtime = conversationRuntime(() => contextFor(agent, {
    refreshProfilePreferenceContext: async () => { if (options.blockContextLoad) await wait(); },
  }), store, { selectedFiles });
  const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
  registerConversationAgentIpc(
    { handle: (channel: string, handler: never) => handlers.set(channel, handler) } as never,
    {} as never,
    async () => ({ conversations: store, selectedFiles, agent: runtime }) as never,
    {} as never,
  );
  const remove = (id: string) => handlers.get("conversations:delete")!({}, id);
  return { faux, store, runtime, remove, entered: entered.promise, release: () => gate.resolve() };
}

for (const blockContextLoad of [false, true]) {
  const phase = blockContextLoad ? "still loading its context" : "waiting for the model";
  test(`a conversation whose run is ${phase} cannot be deleted; it can afterwards`, async () => {
    const { store, runtime, remove, entered, release } = deleteHarness({ blockContextLoad });
    const { id } = await store.create();
    const other = await store.create();
    const run = runtime.prompt({ conversationId: id, text: "执行已批准的投递任务" });
    await entered;

    await assert.rejects(remove(id), /正在处理上一条消息/u);
    await remove(other.id);
    release();
    const detail = await run;

    assert.equal(detail.messages.at(-1)?.content, "任务完成", "the refused delete must not harm the run");
    await assert.rejects(store.get(other.id), /对话不存在/u);
    await remove(id);
    await assert.rejects(store.get(id), /对话不存在/u);
  });
}
