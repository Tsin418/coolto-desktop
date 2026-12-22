import assert from "node:assert/strict";
import test from "node:test";

import {
  blockingContext,
  newConversationStore,
  removeHarnessUserData,
  runtimeWith,
} from "./support/desktop-agent-runtime-harness.js";

// The runtime caches one agent context per conversation for the whole session.
// Deleting a conversation must release its cached context; a conversation that
// is still running keeps it (releasing is a no-op then).
const { registerConversationAgentIpc } = await import("../src/desktop/main/conversation-agent-ipc.js");
test.after(removeHarnessUserData);

function countingRuntime(blockedRefresh = 0) {
  const contexts: Array<ReturnType<typeof blockingContext>> = [];
  const store = newConversationStore();
  const runtime = runtimeWith(() => {
    const harness = blockingContext(contexts.length === 0 ? blockedRefresh : 0);
    contexts.push(harness);
    return harness.context;
  }, store);
  return { contexts, store, runtime };
}

test("releasing a conversation drops its cached context", async () => {
  const { contexts, store, runtime } = countingRuntime();
  const { id } = await store.create();
  await runtime.prompt({ conversationId: id, text: "第一条" });
  await runtime.pendingApprovals(id);
  assert.equal(contexts.length, 1);

  assert.equal(runtime.releaseConversation(id), true);
  await runtime.pendingApprovals(id);
  assert.equal(contexts.length, 2, "the released context was still served from the cache");
});

test("releasing a running conversation is a no-op", async () => {
  const { contexts, store, runtime } = countingRuntime(2);
  const { id } = await store.create();
  const running = runtime.prompt({ conversationId: id, text: "第一条" });
  await contexts[0]!.entered;

  assert.equal(runtime.releaseConversation(id), false);
  contexts[0]!.release();
  await running;
  await runtime.pendingApprovals(id);
  assert.equal(contexts.length, 1);
});

test("the conversations:delete handler releases the deleted conversation", async () => {
  const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
  const order: string[] = [];
  const services = {
    conversations: { delete: async (id: string) => { order.push(`delete ${id}`); } },
    selectedFiles: { release: (id: string) => order.push(`files ${id}`) },
    agent: { isConversationBusy: () => false, releaseConversation: (id: string) => order.push(`context ${id}`) },
  };
  registerConversationAgentIpc(
    { handle: (channel: string, handler: (...args: unknown[]) => Promise<unknown>) => handlers.set(channel, handler) } as never,
    {} as never, async () => services as never, {} as never,
  );

  await handlers.get("conversations:delete")!({}, "conversation-1");

  assert.deepEqual(order.filter((entry) => entry.startsWith("delete") || entry.startsWith("context")),
    ["delete conversation-1", "context conversation-1"]);
});
