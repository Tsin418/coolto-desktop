import assert from "node:assert/strict";
import test from "node:test";

import { nextTick } from "vue";

import { conversation, installChatApi, mountChatSession } from "./support/chat-session-harness.js";
import { deferred, mountComposable, settle } from "./support/renderer-mount.js";

// Renderer modules; the variables keep them out of the Node program of the type check.
const channelModule = "../src/desktop/renderer/src/browser/browser-page-handoff-channel.js";
const handoffModule = "../src/desktop/renderer/src/chat/use-composer-page-handoff.js";

test("a page handed over while an answer is written is sent once the chat takes a message again", async () => {
  const { api, emit } = installChatApi();
  const { chat, unmount } = await mountChatSession();
  const session = chat as typeof chat & { answering: { value: boolean } };
  const { publishBrowserPageHandoff } = await import(channelModule);
  const { useComposerPageHandoff } = await import(handoffModule);
  const asked: string[] = [];
  const first = deferred<ReturnType<typeof conversation>>();
  api.agent.prompt = async (input: { conversationId: string }) => {
    asked.push((input as unknown as { text: string }).text);
    return asked.length === 1 ? first.promise : conversation("A");
  };
  await session.selectConversation("A");
  const host = mountComposable(() => useComposerPageHandoff({
    draft: () => undefined, analyze: (text: string) => { void session.send(text); }, blocked: () => session.answering.value,
  }));
  void session.send("first");
  await nextTick();
  publishBrowserPageHandoff({ sequence: 1, page: { title: "数据分析师", url: "https://jobs.example/1", intent: "analyze_jd" } });
  await nextTick();
  // The answer is complete on the screen some time before the chat takes the next message.
  emit("A", { type: "run.completed" });
  await settle();
  assert.equal(asked.length, 1);
  first.resolve(conversation("A"));
  await settle(); await settle();
  assert.equal(asked.length, 2, "the click was not lost");
  assert.match(asked[1]!, /数据分析师/u);
  host.unmount(); unmount();
});
