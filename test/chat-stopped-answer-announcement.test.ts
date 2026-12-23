// what a screen reader is told when the user presses Stop while an answer is written.
// The real runtime with a slowly streaming model, the real chat session and the real announcements.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { nextTick } from "vue";

import { installChatApi, mountChatSession } from "./support/chat-session-harness.js";
import {
  contextFor, conversationRuntime, fauxAgent, newConversationStore, pause, removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";

after(removeConversationRunFiles);

const announceModule = "../src/desktop/renderer/src/lib/announce.js";
const announcementsModule = "../src/desktop/renderer/src/chat/use-chat-announcements.js";

async function openChat(answer: string, tokensPerSecond: number) {
  const store = newConversationStore();
  const { agent } = fauxAgent([reply(answer)], {}, { tokensPerSecond });
  const runtime = conversationRuntime(() => contextFor(agent), store);
  const { api } = installChatApi();
  api.conversations.list = () => store.list();
  api.conversations.get = (id) => store.get(id);
  api.conversations.create = () => store.create();
  api.agent.prompt = (input) => runtime.prompt(input as never);
  const { chat, unmount } = await mountChatSession();
  await chat.createConversation();
  const { useChatAnnouncements } = await import(announcementsModule);
  const { announcement } = await import(announceModule);
  useChatAnnouncements(chat);
  const said = async () => { await nextTick(); await pause(120); return announcement.value as string; };
  return { chat, runtime, said, unmount };
}

test("control: a finished answer is announced as ready", async () => {
  const { chat, said, unmount } = await openChat("第二个岗位更适合你。", 0);
  await chat.send("哪个岗位适合我？");
  assert.equal(chat.current.value!.lastRun?.status ?? "completed", "completed");
  assert.equal(await said(), "回答完成。 第二个岗位更适合你。");
  unmount();
});

test("an answer the user stopped half-way is not announced as ready", async () => {
  const { chat, runtime, said, unmount } = await openChat(`先说结论：第二个岗位更适合你。${"理由还有很多，下面逐条说明。".repeat(60)}`, 20);
  const sending = chat.send("哪个岗位适合我？");
  await pause(700);
  runtime.stop();
  await sending;
  const last = chat.current.value!.messages.at(-1)!;
  assert.deepEqual([chat.current.value!.lastRun?.status, chat.runError.value], ["cancelled", undefined],
    "control: the run ended as stopped by the user, without an error");
  console.log("kept of the answer:", JSON.stringify(last));
  assert.doesNotMatch(await said(), /回答完成/u);
  unmount();
});
