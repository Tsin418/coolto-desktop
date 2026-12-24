import assert from "node:assert/strict";
import test, { after } from "node:test";

import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { MODEL_TRANSIENT_ERROR } from "../src/agent/agent-errors.js";
import { createOpenAiCompatibleDependencies } from "../src/agent/openai-compatible-runtime.js";
import { isWorthAnotherTry, PROVIDER_ERRORS } from "../src/agent/provider-error-message.js";
import { createRunTerminal } from "../src/desktop/main/agent-run-terminal.js";
import { EMPTY_REPLY_TEXT } from "../src/desktop/main/agent-runtime-terminal.js";
import { projectConversationMessages } from "../src/desktop/main/conversation-presentation.js";
import { modelErrorReason } from "../src/desktop/renderer/src/chat/model-error-kind.js";
import { answerError, clearProviderEnv, startProviderMock } from "./support/provider-mock-server.js";

clearProviderEnv();
const mock = await startProviderMock();
after(() => mock.close());

test("a request the service gave up waiting for says so, and is not called a bad request", async () => {
  mock.answer(answerError(408, ""));
  const { model, streamFn } = createOpenAiCompatibleDependencies("m", mock.baseUrl, () => "key-12345678");
  const result = await (await streamFn(model, { messages: [{ role: "user", content: "hi", timestamp: 1 }] }, {})).result();
  assert.equal(result.errorMessage, PROVIDER_ERRORS.timeout);
  assert.equal(isWorthAnotherTry(result.errorMessage), true);
});

test("the chat knows which of its error lines are about the model service", () => {
  assert.equal(modelErrorReason(`${PROVIDER_ERRORS.rateLimited}\nRate limit reached`), "rateLimited");
  assert.equal(modelErrorReason(MODEL_TRANSIENT_ERROR), "dropped");
  assert.equal(modelErrorReason(EMPTY_REPLY_TEXT), "serverError");
  // The sentences a finished run keeps when the reason was not a fixed one.
  for (const [error, reason] of [["Error: 402", "quota"], ["network down", "dropped"]] as const) {
    assert.equal(modelErrorReason(createRunTerminal({ cancelled: false, error: new Error(error) }).message), reason);
  }
  assert.equal(modelErrorReason("无法读取本机保存的经历。"), undefined);
  assert.equal(modelErrorReason(undefined), undefined);
});

test("the last answer of a turn carries what the whole turn used", () => {
  const answer = (timestamp: number, text: string, input: number, model = "m") => ({
    role: "assistant", timestamp, model, content: text ? [{ type: "text", text }] : [{ type: "toolCall", id: "1", name: "x", arguments: {} }],
    usage: { input, output: input ? 5 : 0, cacheRead: input ? 20 : 0, cacheWrite: 0 }, stopReason: "stop",
  }) as unknown as AgentMessage;
  const asked = (timestamp: number) => ({ role: "user", timestamp, content: "问" }) as AgentMessage;
  const shown = projectConversationMessages([
    asked(1), answer(2, "我先看看。", 100), answer(3, "", 200), answer(4, "好了。", 300),
    asked(5), answer(6, "没有数字。", 0),
    asked(7), answer(8, "从备份里来的。", 0, "restored"),
  ]).filter((message) => message.role === "assistant");
  assert.deepEqual(shown.map((message) => message.usage), [
    undefined,
    { requests: 3, input: 660, output: 15, cacheRead: 60 },
    { requests: 0, input: 0, output: 0, cacheRead: 0 },
    undefined,
  ]);
});
