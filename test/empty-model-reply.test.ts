import assert from "node:assert/strict";
import test from "node:test";
import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { wrapInternalPrompt } from "../src/agent/internal-prompt.js";
import { EMPTY_REPLY_TEXT, withEmptyReply } from "../src/desktop/main/agent-runtime-terminal.js";
import type { ConversationRunTerminal } from "../src/desktop/shared/types.js";

// A small model read the jobs and then sent an empty message: the chat ended in silence.
const completed: ConversationRunTerminal = {
  status: "completed", message: null, artifactId: null, canContinue: false, updatedAt: "2026-12-23T00:00:00.000Z",
};
const user = (content: string) => ({ role: "user", content, timestamp: 1 }) as AgentMessage;
const assistant = (...content: unknown[]) => ({ role: "assistant", content, timestamp: 2 }) as unknown as AgentMessage;
const text = (value: string) => ({ type: "text", text: value });
const call = { type: "toolCall", id: "1", name: "search_jds", arguments: {} };
const result = { role: "toolResult", toolCallId: "1", content: [text("[]")] } as unknown as AgentMessage;

test("a run that ends without a word says so and can be tried again", () => {
  for (const silent of [assistant(), assistant(text("  ")), assistant({ type: "thinking", thinking: "…" })]) {
    const terminal = withEmptyReply(completed, [
      user("你好"), assistant(text("你好")), user("匹配"), assistant(call), result, silent,
    ]);
    assert.equal(terminal.status, "failed");
    assert.equal(terminal.message, EMPTY_REPLY_TEXT);
    assert.equal(terminal.canContinue, true);
  }
});

test("a run that said something, shows a card, was stopped or was not asked by the user stays as it is", () => {
  const silent = [user("匹配"), assistant(call), result, assistant()];
  assert.equal(withEmptyReply(completed, [user("匹配"), assistant(text("我看看"), call), result, assistant()]), completed);
  const waiting: ConversationRunTerminal = { ...completed, awaitingApproval: true };
  assert.equal(withEmptyReply(waiting, silent), waiting);
  const cancelled = { ...completed, status: "cancelled" as const };
  assert.equal(withEmptyReply(cancelled, silent), cancelled);
  assert.equal(withEmptyReply(completed, [user(wrapInternalPrompt("继续")), assistant()]).status, "completed");
  // The host ended the turn after a tool: there was no last word to miss.
  assert.equal(withEmptyReply(completed, [user("匹配"), assistant(call), result]), completed);
});
