import assert from "node:assert/strict";
import test from "node:test";

import { at, conversation, installChatApi, message, mountChatSession } from "./support/chat-session-harness.js";

const { api } = installChatApi();
const { terminalActions } = await import(
  new URL("../src/desktop/renderer/src/chat/continue-request.ts", import.meta.url).href);

test("a second click while the first is being started does nothing", async () => {
  for (const button of ["continueLastRun", "restartLastRun"] as const) {
    const task = { id: "mine", conversationId: "A", status: "paused", updatedAt: at(9) };
    const resumed: string[] = [], sent: string[] = [];
    Object.assign(api, { agentTasks: {
      list: async () => [task],
      resume: async (id: string) => {
        if (resumed.includes(id)) throw new Error("AgentTask 已在运行中");
        resumed.push(id);
      },
      get: async () => ({ task, grant: { expiresAt: "2999-01-01T00:00:00.000Z" } }),
    } });
    api.conversations.get = async (id: string) => conversation(id, [message("user", 1, "Start a task")]);
    const { chat, unmount } = await mountChatSession();
    await chat.selectConversation("A");
    const actions = terminalActions({ lastRun: () => null, unanswered: () => false, retry: async () => undefined,
      resumeTask: (chat as unknown as { resumeTask(): Promise<boolean> }).resumeTask,
      sendRequest: (text: string) => { sent.push(text); } });
    await Promise.all([actions[button](), actions[button]()]);
    assert.deepEqual([resumed, sent, chat.runError.value], [["mine"], [], undefined], button);
    unmount();
  }
});
