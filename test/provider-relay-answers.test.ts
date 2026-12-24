import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";

import { forgetLearnedParameters } from "../src/agent/provider-parameter-retry.js";
import { answerError, clearProviderEnv, startProviderMock, type MockAnswer } from "./support/provider-mock-server.js";
import { LOOKUP, replayChat } from "./support/provider-replay-chat.js";
import { replay } from "./support/provider-replays.js";

const mock = await startProviderMock();
after(() => mock.close());
beforeEach(() => { clearProviderEnv(); mock.requests.length = 0; forgetLearnedParameters(); });

/** A relay that answers in one piece but says it is an event stream. */
const mislabelled = (message: object, finish: string): MockAnswer => (_request, response) => {
  response.writeHead(200, { "content-type": "text/event-stream" });
  response.end(`\n${JSON.stringify({ id: "1", object: "chat.completion", created: 1, model: "m",
    choices: [{ index: 0, message, finish_reason: finish }] })}`);
};

test("a whole answer labelled as an event stream is read", async () => {
  const chat = replayChat(mock);
  const { error, answer } = await chat.ask("查",
    mislabelled({ role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function",
      function: { name: LOOKUP, arguments: JSON.stringify({ query: "a" }) } }] }, "tool_calls"),
    mislabelled({ role: "assistant", content: "查到了。" }, "stop"));
  assert.deepEqual([error, answer, chat.executed.length, mock.requests.length], ["", "查到了。", 1, 2]);
});

test("GPT-6 Luna behind a relay is asked with reasoning off from the first request", async () => {
  await replayChat(mock, { model: "gpt-6-luna" }).ask("你好", replay("openai", { text: "好。" }));
  const { body } = mock.requests[0]!;
  assert.equal(body.reasoning_effort, "none");
  assert.equal("temperature" in body, false);
  assert.ok(body.max_completion_tokens);
  mock.requests.length = 0;
  await replayChat(mock, { model: "openai/gpt-6-luna" }).ask("你好", replay("openai", { text: "好。" }));
  assert.equal("reasoning_effort" in mock.requests[0]!.body, false, "another name may be another model");
});

test("a relay that does not take the field gets the request without it", async () => {
  const chat = replayChat(mock, { model: "gpt-6-sol" });
  const { error, answer } = await chat.ask("你好",
    answerError(400, { error: { message: "Unrecognized request argument supplied: reasoning_effort" } }),
    replay("openai", { text: "好。" }));
  assert.deepEqual([error, answer, "reasoning_effort" in mock.requests[1]!.body], ["", "好。", false]);
});
