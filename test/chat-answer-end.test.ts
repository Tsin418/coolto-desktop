import assert from "node:assert/strict";
import test from "node:test";

import { conversation, installChatApi, message, mountChatSession } from "./support/chat-session-harness.js";
import { deferred, mountComposable, settle } from "./support/renderer-mount.js";

// The page showed the end of an answer before it was saved. A message sent in between was dropped
// without a word, and a file added in between was refused or taken off with the one before it.
const { api, emit } = installChatApi();
const modules = {
  answerEnd: "../src/desktop/renderer/src/chat/answer-end.js",
  attachment: "../src/desktop/renderer/src/attachments/use-conversation-attachment.js",
  sending: "../src/desktop/renderer/src/app/use-chat-sending.js",
};

interface Attached { id: string; filename: string }
async function openChat() {
  const files = new Map<string, Attached>();
  const refusals: string[] = [];
  const steps: string[] = [];
  let count = 0;
  const attachments = {
    list: async (id: string) => files.has(id) ? [files.get(id)!] : [],
    selectFile: async (id: string, file: { name: string }) => {
      const added = { id: `file-${count += 1}`, filename: file.name };
      files.set(id, added);
      return { ...added, type: "text", sizeBytes: 1 };
    },
    remove: async ({ conversationId, fileId }: { conversationId: string; fileId: string }) => {
      if (files.get(conversationId)?.id !== fileId) { refusals.push(fileId); throw new Error("附件不存在"); }
      files.delete(conversationId);
    },
  };
  const answers: Array<ReturnType<typeof deferred<void>>> = [];
  const prompts: Array<{ text: string; file: string | undefined }> = [];
  Object.assign(api, { attachments, agentTasks: { list: async () => [] } });
  api.agent.prompt = async (input: { conversationId: string; text?: string }) => {
    prompts.push({ text: input.text!, file: files.get(input.conversationId)?.filename });
    steps.push("sent");
    const answer = deferred<void>();
    answers.push(answer);
    await answer.promise;
    return conversation(input.conversationId, [message("user", 1, input.text!), message("assistant", 2, "好")]);
  };
  const { chat, unmount } = await mountChatSession();
  await chat.selectConversation("A");
  const { createAnswerEnd } = await import(modules.answerEnd);
  const { useConversationAttachment } = await import(modules.attachment);
  const { useChatSending } = await import(modules.sending);
  const view = mountComposable(() => {
    const answerEnd = createAnswerEnd(chat);
    const attachment = useConversationAttachment(() => chat.current.value?.id, answerEnd.saved);
    return {
      attachment,
      ...useChatSending({ session: chat, attachment, answerEnd, beforeSending: () => { steps.push("panel closed"); }, restoreContext: settle }),
    };
  });
  await settle();
  const file = (name: string) => ({ name, type: "text/plain" }) as File;
  return {
    chat, prompts, files, refusals, steps, file, ...view.result as {
      attachment: { attachment: { value: Attached | undefined }; selectFile(file: File): Promise<void>; error: { value?: string } };
      send(text: string): Promise<boolean>;
      resumeTask(): Promise<boolean>;
    },
    endOfAnswer: () => { emit("A", { type: "run.completed" }); },
    saved: async (index: number) => { answers[index]!.resolve(); await settle(); await settle(); await settle(); },
    close: () => { view.unmount(); unmount(); },
  };
}

test("a message sent while the last answer is being saved goes out after it", async () => {
  const chat = await openChat();
  const first = chat.send("第一条");
  await settle();
  chat.endOfAnswer();
  const second = chat.send("第二条");
  await settle();
  assert.deepEqual(chat.prompts.map(({ text }) => text), ["第一条"]);
  await chat.saved(0);
  assert.equal(await first, true);
  assert.deepEqual(chat.prompts.map(({ text }) => text), ["第一条", "第二条"]);
  await chat.saved(1);
  assert.equal(await second, true);
  chat.close();
});

test("a file added while the last answer is being saved stays, and the one sent before is taken off", async () => {
  const chat = await openChat();
  await chat.attachment.selectFile(chat.file("旧简历.txt"));
  const first = chat.send("看看这份");
  await settle();
  chat.endOfAnswer();
  const added = chat.attachment.selectFile(chat.file("新简历.txt"));
  const second = chat.send("再看这份");
  await chat.saved(0);
  await Promise.all([first, added]);
  assert.deepEqual(chat.prompts, [{ text: "看看这份", file: "旧简历.txt" }, { text: "再看这份", file: "新简历.txt" }]);
  assert.equal(chat.attachment.attachment.value?.filename, "新简历.txt");
  await chat.saved(1);
  await second;
  assert.equal(chat.attachment.attachment.value, undefined);
  assert.deepEqual([[...chat.files], chat.refusals, chat.attachment.error.value], [[], [], undefined]);
  chat.close();
});

test("leaving for another chat keeps its file, and the message that waited is not sent there", async () => {
  const chat = await openChat();
  await chat.attachment.selectFile(chat.file("甲.txt"));
  const first = chat.send("第一条");
  await settle();
  chat.endOfAnswer();
  const waiting = chat.send("第二条");
  await chat.chat.selectConversation("B");
  await settle();
  assert.equal(await waiting, false);
  await chat.attachment.selectFile(chat.file("乙.txt"));
  await chat.saved(0);
  await first;
  assert.deepEqual(chat.prompts.map(({ text }) => text), ["第一条"]);
  assert.equal(chat.attachment.attachment.value?.filename, "乙.txt");
  assert.deepEqual([...chat.files.keys()], ["B"]);
  chat.close();
});

test("while an answer is being written a message is refused and given back at once", async () => {
  const chat = await openChat();
  const first = chat.send("第一条");
  await settle();
  assert.deepEqual(chat.steps, ["panel closed", "sent"]);
  assert.equal(await chat.send("第二条"), false);
  await chat.saved(0);
  assert.equal(await first, true);
  chat.close();
});

// The buttons that go on after a model service error ask for a stopped task before they send.
test("a button of an ended run pressed while the last answer is being saved is not swallowed", async () => {
  const chat = await openChat();
  const first = chat.send("第一条");
  await settle();
  chat.endOfAnswer();
  let handled: boolean | undefined;
  const pressed = chat.resumeTask().then((done) => { handled = done; });
  await settle();
  assert.equal(handled, undefined);
  await chat.saved(0);
  await Promise.all([first, pressed]);
  // No task was stopped here, so the button goes on to send its request.
  assert.equal(handled, false);
  chat.close();
});
