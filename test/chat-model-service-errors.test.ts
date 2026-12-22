import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after, beforeEach } from "node:test";

import { PROVIDER_ERRORS } from "../src/agent/provider-error-message.js";
import { createCooltoAgent } from "../src/agent/create-agent.js";
import { createOpenAiCompatibleDependencies } from "../src/agent/openai-compatible-runtime.js";
import { rendererSafeErrorMessage } from "../src/desktop/main/ipc-error-sanitizer.js";
import { setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";
import { translateSentences } from "../src/desktop/renderer/src/i18n/host-sentences.js";
import { installChatApi, mountChatSession } from "./support/chat-session-harness.js";
import {
  contextFor, conversationRuntime, newConversationStore, removeConversationRunFiles,
} from "./support/conversation-run-harness.js";
import { answerError, answerText, clearProviderEnv, startProviderMock } from "./support/provider-mock-server.js";

// From the HTTP answer to the sentence in the chat: real model requests, the real
// runtime and conversation files, the real chat session.
const mock = await startProviderMock();
after(async () => { await mock.close(); await removeConversationRunFiles(); });
beforeEach(() => { clearProviderEnv(); mock.requests.length = 0; });
const REMOTE = "https://llm.example.com/v1";

async function chatOn(address: string, apiKey: string) {
  const store = newConversationStore();
  const runtime = conversationRuntime(() => contextFor(createCooltoAgent({ tools: [] },
    createOpenAiCompatibleDependencies("some-model", address, () => apiKey))), store);
  const { api } = installChatApi();
  api.conversations.list = () => store.list();
  api.conversations.get = (id) => store.get(id);
  api.conversations.create = () => store.create();
  api.agent.prompt = (input) => runtime.prompt(input as never).catch((error: unknown) => {
    // What Electron makes of a rejected handler.
    throw new Error(`Error invoking remote method 'agent:prompt': Error: ${rendererSafeErrorMessage(error)}`);
  });
  const { chat, unmount } = await mountChatSession();
  const send = (text: string) => address === REMOTE ? mock.at(address, () => chat.send(text)) : chat.send(text);
  return { chat, store, send, unmount };
}

async function shownAfterSending(address: string, apiKey: string): Promise<string> {
  const { chat, send, unmount } = await chatOn(address, apiKey);
  await chat.createConversation();
  await send("帮我写简历");
  const text = chat.runError.value ?? "";
  unmount();
  return text;
}

test("no key, 401, 429 and an unreachable server each say in Chinese what to do", async () => {
  assert.equal(await shownAfterSending(REMOTE, ""), PROVIDER_ERRORS.notConfigured);
  assert.equal(mock.requests.length, 0);
  mock.answer(answerError(401, { error: { message: "Incorrect API key provided", code: "invalid_api_key" } }));
  assert.equal(await shownAfterSending(REMOTE, "wrong-key-1234"), PROVIDER_ERRORS.keyRejected);
  mock.answer(answerError(429, { error: { message: "Rate limit reached for requests" } }));
  assert.equal(await shownAfterSending(REMOTE, "key-12345678"),
    `${PROVIDER_ERRORS.rateLimited}\nRate limit reached for requests`);
  const stopped = await startProviderMock();
  await stopped.close();
  assert.equal(await shownAfterSending(stopped.baseUrl, ""), PROVIDER_ERRORS.localUnreachable);
});

test("in English mode every line of these messages is English", () => {
  setLocale("en-US");
  try {
    for (const text of Object.values(PROVIDER_ERRORS)) {
      assert.doesNotMatch(translate(text), /[一-鿿]/u, text);
      // As the component shows it: the service's own words follow on a second line.
      const shown = `${text}\nRate limit reached`.split("\n").map(translateSentences);
      assert.deepEqual(shown, [translate(text), "Rate limit reached"]);
    }
  } finally { setLocale("zh-CN"); }
  const view = readFileSync(new URL("../src/desktop/renderer/src/components/ChatRunError.vue", import.meta.url), "utf8");
  assert.match(view, /message\.split\("\\n"\)\.map\(translateSentences\)/u,
    "a message with the service's own words on a second line has no translation as a whole");
});

test("after failed sends, a new conversation is empty and the failed ones keep their message", async () => {
  const { chat, store, send, unmount } = await chatOn(REMOTE, "");
  await chat.createConversation();
  const first = chat.current.value!.id;
  await send("第一条");
  assert.equal(chat.runError.value, PROVIDER_ERRORS.notConfigured);
  const listed = () => chat.conversations.value.map((item) => [item.id, item.title, item.messageCount]);
  assert.deepEqual(listed().find(([id]) => id === first), [first, "第一条", 1], "the sidebar still calls it empty");

  await chat.createConversation();
  const second = chat.current.value!.id;
  assert.notEqual(second, first);
  await send("第二条");
  // The user looks at the first one again, then asks for a new conversation.
  await chat.selectConversation(first);
  assert.deepEqual(chat.current.value?.messages.map((message) => message.content), ["第一条"]);
  await chat.createConversation();
  assert.ok(![first, second].includes(chat.current.value!.id), "a failed chat was offered as a new conversation");
  assert.deepEqual(chat.current.value?.messages, []);
  assert.equal(chat.runError.value, undefined);
  assert.deepEqual((await store.get(second)).messages.map((message) => message.content), ["第二条"]);
  // Earlier tests in this file share the conversation folder, so look these three up.
  const entry = (id: string) => listed().find(([listedId]) => listedId === id)?.slice(1);
  assert.deepEqual([first, second, chat.current.value!.id].map(entry), [["第一条", 1], ["第二条", 1], ["新对话", 0]]);
  unmount();
});

test("a failing list refresh does not replace the reason the send failed", async () => {
  const { chat, send, unmount } = await chatOn(REMOTE, "");
  await chat.createConversation();
  const { api } = installChatApi();
  api.agent.prompt = async () => { throw new Error(PROVIDER_ERRORS.notConfigured); };
  api.conversations.list = async () => { throw new Error("EBUSY: resource busy"); };
  await send("你好");
  assert.equal(chat.runError.value, PROVIDER_ERRORS.notConfigured);
  unmount();
});

test("a model that answers leaves no error", async () => {
  mock.answer(answerText("你好"));
  assert.equal(await shownAfterSending(mock.baseUrl, ""), "");
});
