import assert from "node:assert/strict";
import test from "node:test";

import { at, conversation, installChatApi, message, mountChatSession } from "./support/chat-session-harness.js";

const { api } = installChatApi();
const { terminalActions } = await import(
  new URL("../src/desktop/renderer/src/chat/continue-request.ts", import.meta.url).href);

async function chatWith(tasks: object[], messages = [message("user", 1, "Start a task")]) {
  const resumed: string[] = [], sent: string[] = [];
  Object.assign(api, { agentTasks: {
    list: async () => tasks, resume: async (id: string) => { resumed.push(id); },
    // Permission that still holds: what the task page needs to offer "继续".
    get: async (id: string) => ({ task: tasks.find((entry) => (entry as { id: string }).id === id), grant: { expiresAt: "2999-01-01T00:00:00.000Z" } }),
  } });
  api.conversations.get = async (id: string) => conversation(id, messages);
  const { chat, unmount } = await mountChatSession();
  await chat.selectConversation("A");
  const actions = terminalActions({ lastRun: () => null, unanswered: () => false, retry: async () => undefined,
    resumeTask: (chat as unknown as { resumeTask(): Promise<boolean> }).resumeTask, sendRequest: (text: string) => { sent.push(text); } });
  return { actions, resumed, sent, unmount };
}
const task = (id: string, conversationId: string, status: string, second: number) => ({ id, conversationId, status, updatedAt: at(second) });

// "继续完成" below a stopped task sent a message: the model got the chat's tools, and the task stayed paused.
test("the buttons below a stopped task run that task on, not a message in its chat", async () => {
  for (const button of ["continueLastRun", "restartLastRun"] as const) {
    const { actions, resumed, sent, unmount } = await chatWith([task("other", "B", "paused", 9), task("mine", "A", "paused", 9)]);
    await actions[button]();
    assert.deepEqual([resumed, sent], [["mine"], []], button);
    unmount();
  }
});

test("a chat without a stopped task, or with a newer message, goes on with a message as before", async () => {
  const later = [message("user", 1, "Start a task"), message("user", 20, "Something else")];
  for (const [tasks, messages] of [[[task("done", "A", "failed", 9)], undefined], [[task("mine", "A", "paused", 9)], later]] as const) {
    const { actions, resumed, sent, unmount } = await chatWith([...tasks], messages);
    await actions.continueLastRun();
    assert.deepEqual(resumed, []);
    assert.match(sent[0] ?? "", /继续完成/u);
    unmount();
  }
});

// "继续完成" below a stopped "继续排版" sent a plain message: the resume was usable, so nothing happened.
test("a stopped layout run goes on as a layout run; one copy of the message stays", async () => {
  const { polishResume, polishUnanswered } = await import(
    new URL("../src/desktop/renderer/src/resume-workspace/polish-resume.ts", import.meta.url).href);
  const asked: any[] = [], sent: string[] = [];
  Object.assign(api, { agentTasks: { list: async () => [] } });
  api.conversations.get = async (id: string) => conversation(id);
  api.agent.prompt = async (input: any) => {
    asked.push(input);
    return conversation(input.conversationId, [message("user", asked.length, input.text)]);
  };
  const mounted = await mountChatSession();
  const chat = mounted.chat as any;
  await chat.selectConversation("A");
  await polishResume({ running: chat.running, send: chat.send, resumeWorkspace: {
    activeDraft: { value: { artifactId: "draft-1" } }, flushPendingEdits: async () => true } });
  assert.equal(polishUnanswered(chat.current.value, chat.referenceOf), true);
  await terminalActions({ lastRun: () => null, unanswered: () => true, resumeTask: chat.resumeTask, retry: chat.retry,
    polishing: () => polishUnanswered(chat.current.value, chat.referenceOf), sendRequest: (text: string) => { sent.push(text); },
  }).continueLastRun();
  assert.deepEqual(sent, []);
  assert.deepEqual(asked.map(({ retry, resumeReference }) => [retry, resumeReference.request, resumeReference.artifactId]),
    [[undefined, "polish_layout", "draft-1"], [true, "polish_layout", "draft-1"]]);
  assert.equal(chat.current.value.messages.length, 1);
  chat.current.value.messages.push(message("assistant", 9, "版面已重新排过。"));
  assert.equal(polishUnanswered(chat.current.value, chat.referenceOf), false);
  mounted.unmount();
});
