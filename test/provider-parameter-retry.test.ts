import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";

import { createCooltoAgent } from "../src/agent/create-agent.js";
import { createOpenAiCompatibleDependencies } from "../src/agent/openai-compatible-runtime.js";
import { PROVIDER_ERRORS } from "../src/agent/provider-error-message.js";
import { forgetLearnedParameters } from "../src/agent/provider-parameter-retry.js";
import { answerError, answerText, clearProviderEnv, startProviderMock, type MockAnswer,
  type RecordedRequest } from "./support/provider-mock-server.js";

// A model we do not know may refuse a field every other model takes. The run failed with
// "模型服务不接受这次请求", and nothing in Settings could fix it.
const mock = await startProviderMock();
after(() => mock.close());
beforeEach(() => { clearProviderEnv(); mock.requests.length = 0; forgetLearnedParameters(); });

const refuse = (message: string, status = 400) => answerError(status, { error: { message } });
/** Answers like a service that checks every request for the fields it does not take. */
const strict = (...rules: Array<[test: (body: RecordedRequest["body"]) => boolean, message: string]>): MockAnswer =>
  (request, response) => {
    const broken = rules.find(([refuses]) => refuses(request.body));
    return (broken ? refuse(broken[1]) : answerText("done"))(request, response);
  };

async function ask(model = "new-reasoner", baseUrl = mock.baseUrl) {
  const agent = createCooltoAgent({ systemPrompt: "SYSTEM", tools: [] },
    createOpenAiCompatibleDependencies(model, baseUrl, () => "key"));
  await agent.prompt("hi");
  const last = agent.getMessages().at(-1) as { stopReason?: string; errorMessage?: string };
  return { ok: last.stopReason === "stop", error: last.errorMessage ?? "" };
}
const sent = () => mock.requests.map(({ body }) => body);

test("a refused temperature is left out once and stays left out for this model", async () => {
  mock.answer(strict([(body) => "temperature" in body, "invalid temperature: only 1 is allowed for this model"]));
  assert.equal((await ask()).ok, true);
  assert.deepEqual(sent().map((body) => "temperature" in body), [true, false]);
  assert.equal((await ask()).ok, true);
  assert.equal(mock.requests.length, 3, "the second conversation asks right the first time");
  assert.equal((await ask("another-model")).ok, true);
  assert.equal(mock.requests.length, 5, "another model learns for itself");
});

test("max_tokens becomes max_completion_tokens, and a second refused field is handled too", async () => {
  mock.answer(strict(
    [(body) => "max_tokens" in body,
      "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead."],
    [(body) => "temperature" in body,
      "Unsupported value: 'temperature' does not support 0.1 with this model. Only the default (1) value is supported."],
  ));
  assert.equal((await ask()).ok, true);
  assert.equal(mock.requests.length, 3);
  const last = sent().at(-1)!;
  assert.equal(last.max_completion_tokens, sent()[0]!.max_tokens);
  assert.equal("max_tokens" in last || "temperature" in last, false);
});

for (const [name, message, limit] of [
  ["DashScope", "<400> InternalError.Algo.InvalidParameter: Range of max_tokens should be [1, 8192]", 8_192],
  ["OpenAI", "max_tokens is too large: 16384. This model supports at most 4096 completion tokens, whereas you provided 16384.", 4_096],
  ["no number", "max_tokens is not permitted", undefined],
] as const) {
  test(`a reply limit that is too high follows what the service names (${name})`, async () => {
    mock.answer(strict([(body) => Number(body.max_tokens ?? 0) > (limit ?? 0), message]));
    assert.equal((await ask()).ok, true);
    assert.deepEqual(sent().map((body) => body.max_tokens), [16_384, limit]);
  });
}

test("reasoning_effort is turned off when the service takes tools only without it", async () => {
  mock.answer(strict([(body) => body.reasoning_effort !== "none",
    "Function tools with reasoning_effort are not supported for gpt-6-x in /v1/chat/completions. Set reasoning_effort to 'none'."]));
  assert.equal((await ask()).ok, true);
  assert.equal(sent().at(-1)!.reasoning_effort, "none");
});

test("a service that refuses everything gets one retry per field, then the error is shown", async () => {
  mock.answer(refuse("temperature is not supported by this model"));
  const { ok, error } = await ask();
  assert.equal(ok, false);
  assert.equal(mock.requests.length, 2);
  assert.match(error, new RegExp(PROVIDER_ERRORS.badRequest, "u"));
  mock.requests.length = 0;
  await ask();
  assert.equal("temperature" in sent()[0]!, true, "a change that did not help is not remembered");
});

test("other refusals are not retried", async () => {
  for (const message of ["This model's maximum context length is 32768 tokens. However, you requested 40000 tokens "
    + "(23616 in the messages, 16384 in the completion). Please reduce max_tokens or the messages.",
  "The model `x` does not exist", "tools are not supported"]) {
    mock.requests.length = 0;
    mock.answer(refuse(message));
    assert.equal((await ask()).ok, false);
    assert.equal(mock.requests.length, 1, message);
  }
  mock.requests.length = 0;
  mock.answer(refuse("temperature is wrong", 401));
  await ask();
  assert.equal(mock.requests.length, 1, "only 400 and 422 are about the request's fields");
});

test("a conversation that fills the window ends in a sentence instead of a one-token reply", async () => {
  mock.answer(answerText("好"));
  const agent = createCooltoAgent({ systemPrompt: "经历".repeat(80_000), tools: [] },
    createOpenAiCompatibleDependencies("small-local-model", mock.baseUrl, () => "key", 32_000));
  await assert.rejects(async () => {
    await agent.prompt("hi");
    throw new Error((agent.getMessages().at(-1) as { errorMessage?: string }).errorMessage);
  }, { message: PROVIDER_ERRORS.contextTooLong });
  assert.equal(mock.requests.length, 0, "nothing is sent that cannot be answered");
});
