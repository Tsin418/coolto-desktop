import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";

import { isInterruptedRunError } from "../src/agent/agent-errors.js";
import { PROVIDER_ERRORS } from "../src/agent/provider-error-message.js";
import { createCooltoAgent } from "../src/agent/create-agent.js";
import { createOpenAiCompatibleDependencies } from "../src/agent/openai-compatible-runtime.js";
import { installChatApi, mountChatSession } from "./support/chat-session-harness.js";
import { contextFor, conversationRuntime, newConversationStore, removeConversationRunFiles } from
  "./support/conversation-run-harness.js";
import { answerError, answerText, clearProviderEnv, startProviderMock } from "./support/provider-mock-server.js";
import { chunk, stream } from "./support/provider-replays.js";

// A connection that dropped near the end of a long answer took the whole answer with it: the
// text on screen vanished, and only the error stayed.
const mock = await startProviderMock();
after(async () => { await mock.close(); await removeConversationRunFiles(); });
beforeEach(() => { clearProviderEnv(); mock.requests.length = 0; });

const WRITTEN = "先说结论：第二个岗位更适合你。理由有三点";
const broken = stream([chunk({ content: WRITTEN })], { cut: true });
const shape = (messages: Array<{ role: string; content: string; unfinished?: true }>) =>
  messages.map(({ role, content, unfinished }) => [role, content, unfinished ?? false]);

async function openChat() {
  const store = newConversationStore();
  const runtime = conversationRuntime(() => contextFor(createCooltoAgent({ tools: [] },
    createOpenAiCompatibleDependencies("some-model", mock.baseUrl, () => "test-key"))), store);
  const { api } = installChatApi();
  api.conversations.list = () => store.list();
  // The page reads the saved answer after a failure and nothing waits for that, so the test does.
  let lastRead: Promise<unknown> = Promise.resolve();
  api.conversations.get = (id) => {
    const read = store.get(id);
    lastRead = read;
    return read;
  };
  const writtenShown = async () => { await lastRead; await new Promise((resolve) => setImmediate(resolve)); };
  api.conversations.create = () => store.create();
  api.agent.prompt = (input) => runtime.prompt(input as never);
  const { chat, unmount } = await mountChatSession();
  await chat.createConversation();
  return { chat, store, unmount, writtenShown };
}

for (const [name, second] of [
  ["the second try breaks off too", broken],
  ["the second try gets no answer at all", answerError(500, { error: { message: "down" } })],
] as const) {
  test(`what was written before the failure stays, and one click asks again (${name})`, async () => {
    const { chat, store, unmount, writtenShown } = await openChat();
    mock.answer(broken, second);
    await chat.send("哪个岗位适合我？");
    assert.ok(chat.runError.value);
    await writtenShown();
    const kept = [["user", "哪个岗位适合我？", false], ["assistant", WRITTEN, true]];
    assert.deepEqual(shape(chat.current.value!.messages), kept);
    assert.deepEqual(shape((await store.get(chat.current.value!.id)).messages), kept, "also after a relaunch");

    mock.requests.length = 0;
    mock.answer(answerText("完整的回答"));
    await chat.retry();
    assert.equal(chat.runError.value, undefined);
    assert.deepEqual(shape(chat.current.value!.messages), [kept[0], ["assistant", "完整的回答", false]]);
    assert.deepEqual(mock.requests[0]!.body.messages.filter(({ role }) => role !== "system").map(({ role }) => role), ["user"],
      "the message is sent once, without the broken answer");
    unmount();
  });
}

test("a new message after a broken answer works, and the model does not see half a sentence as its own", async () => {
  const { chat, unmount, writtenShown } = await openChat();
  mock.answer(broken);
  await chat.send("哪个岗位适合我？");
  await writtenShown();
  mock.requests.length = 0;
  mock.answer(answerText("好的"));
  await chat.send("那就说重点");
  assert.deepEqual(shape(chat.current.value!.messages).map(([, content]) => content),
    ["哪个岗位适合我？", WRITTEN, "那就说重点", "好的"]);
  assert.equal(mock.requests[0]!.rawBody.includes(WRITTEN), false);
  unmount();
});

test("an answer that the service broke off counts as interrupted, so a kept resume draft is mentioned", () => {
  assert.equal(isInterruptedRunError(`${PROVIDER_ERRORS.interrupted}\nOverloaded`), true);
  assert.equal(isInterruptedRunError(PROVIDER_ERRORS.keyRejected), false);
});
