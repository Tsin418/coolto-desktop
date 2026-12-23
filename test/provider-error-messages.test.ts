import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";

import type { CooltoAgentEvent } from "../src/agent/events.js";
import { createCooltoAgent } from "../src/agent/create-agent.js";
import { createOpenAiCompatibleDependencies } from "../src/agent/openai-compatible-runtime.js";
import { PROVIDER_ERRORS } from "../src/agent/provider-error-message.js";
import { createRunTerminal } from "../src/desktop/main/agent-run-terminal.js";
import { desktopErrorMessage } from "../src/desktop/renderer/src/chat/desktop-error-message.js";
import { answerError, answerText, clearProviderEnv, startProviderMock,
  type MockAnswer } from "./support/provider-mock-server.js";

// A refused request showed the service's raw English JSON, sometimes with the key in it.
// The user has to learn which setting to fix.
const mock = await startProviderMock();
after(() => mock.close());
beforeEach(() => { clearProviderEnv(); mock.requests.length = 0; });

const KEY = "my-Secret.Key/123456";
const REMOTE = "https://llm.example.com/v1";
const error = (message: string, extra: object = {}) => ({ error: { message, ...extra } });

/** What the chat shows after one message to a provider that behaves like `answer`. */
async function shown(answer: MockAnswer, address = REMOTE, apiKey = KEY): Promise<string> {
  mock.answer(answer);
  const dependencies = createOpenAiCompatibleDependencies("some-model", address, () => apiKey);
  const agent = createCooltoAgent({ tools: [] }, dependencies);
  const events: CooltoAgentEvent[] = [];
  agent.subscribe((event) => { events.push(event); });
  await (address === REMOTE ? mock.at(address, () => agent.prompt("hi")) : agent.prompt("hi"));
  const failed = events.findLast((event) => event.type === "run.failed");
  const text = desktopErrorMessage(agent.runStopError ?? "");
  assert.equal(desktopErrorMessage(failed?.type === "run.failed" ? failed.message : ""), text,
    "the live event and the final answer say the same");
  assert.equal(text.includes(KEY), false, "the key is never shown");
  assert.equal(JSON.stringify(agent.getMessages()).includes(KEY), false, "nor kept in the conversation");
  return text;
}

test("401 points at the key and never repeats it", async () => {
  const quoted = answerError(401, error(`Incorrect API key provided: ${KEY}.`, { code: "invalid_api_key" }));
  assert.equal(await shown(quoted), PROVIDER_ERRORS.keyRejected);
  assert.equal(mock.requests.length, 1);
  assert.equal(await shown(answerError(401, error("missing bearer token")), mock.baseUrl, ""),
    PROVIDER_ERRORS.keyRequired);
});

test("404 tells a wrong model name from a wrong address", async () => {
  for (const answer of [
    answerError(404, error("The model `some-model` does not exist or you do not have access to it.", { code: "model_not_found" })),
    answerError(404, error('model "some-model" not found, try pulling it first')),
    answerError(400, error("Model Not Exist", { type: "invalid_request_error" })),
  ]) assert.match(await shown(answer), /^模型服务找不到这个模型。.*核对模型名/u);
  for (const answer of [
    answerError(404, error("Invalid URL (POST /chat/completions)")),
    answerError(404, "404 page not found", "text/plain"),
    answerError(200, "<!doctype html><title>Relay console</title>", "text/html; charset=utf-8"),
  ]) assert.equal(await shown(answer), PROVIDER_ERRORS.addressNotFound);
});

test("429 and 402 tell a spent quota from too many requests", async () => {
  assert.equal(await shown(answerError(429, error("Rate limit reached for requests"))),
    `${PROVIDER_ERRORS.rateLimited}\nRate limit reached for requests`);
  assert.equal(await shown(answerError(429, error("You exceeded your current quota, please check your plan and billing details.",
    { code: "insufficient_quota" }))), PROVIDER_ERRORS.quota);
  assert.equal(await shown(answerError(402, error("Insufficient Balance"))), PROVIDER_ERRORS.quota);
});

test("400 names the cause it can recognise and quotes the service without the key", async () => {
  const cases: Array<[string, string]> = [
    ["registry.ollama.ai/library/gemma:2b does not support tools", PROVIDER_ERRORS.toolsUnsupported],
    ["max_tokens must be less than or equal to 8192", PROVIDER_ERRORS.outputLimit],
    ["This model's maximum context length is 32768 tokens. However, you requested 40000 tokens.",
      PROVIDER_ERRORS.contextTooLong],
    ["Unrecognized request argument supplied: foo", PROVIDER_ERRORS.badRequest],
    ["Unsupported parameter: 'max_tokens' is not supported with this model.", PROVIDER_ERRORS.badRequest],
  ];
  for (const [said, expected] of cases) {
    assert.equal(await shown(answerError(400, error(said))), `${expected}\n${said}`);
  }
  assert.equal(await shown(answerError(400, error(`Bad header Bearer ${KEY} or sk-ab***yz`))),
    `${PROVIDER_ERRORS.badRequest}\nBad header Bearer [redacted] or [redacted]`);
  assert.equal(await shown(answerError(400, "", "text/plain")), PROVIDER_ERRORS.badRequest);
});

test("403 and 5xx are explained too", async () => {
  assert.equal(await shown(answerError(403, error("Country not supported"))),
    `${PROVIDER_ERRORS.forbidden}\nCountry not supported`);
  assert.equal(await shown(answerError(503, "<html>upstream down</html>", "text/html")), PROVIDER_ERRORS.serverError);
});

test("a server that is not running is reported at once, with what to check", async () => {
  const stopped = await startProviderMock();
  await stopped.close();
  assert.equal(await shown(answerText("unused"), stopped.baseUrl, ""), PROVIDER_ERRORS.localUnreachable);
  assert.equal(await shown(answerText("unused"), mock.baseUrl.replace("http:", "https:"), ""),
    PROVIDER_ERRORS.insecure);
  assert.equal(mock.requests.length, 0);
});

test("an unknown host name is an address problem; a dropped connection is still retried once", async () => {
  const realFetch = globalThis.fetch;
  const attempts = async (code: string) => {
    let count = 0;
    globalThis.fetch = (async () => {
      count += 1;
      throw new TypeError("fetch failed", { cause: Object.assign(new Error(code), { code }) });
    }) as typeof fetch;
    const agent = createCooltoAgent({ tools: [] }, createOpenAiCompatibleDependencies("m", REMOTE, () => KEY));
    try { await agent.prompt("hi"); } finally { globalThis.fetch = realFetch; }
    return [count, agent.runStopError];
  };
  assert.deepEqual(await attempts("ENOTFOUND"), [1, PROVIDER_ERRORS.unreachable]);
  const [count, message] = await attempts("ECONNRESET");
  assert.equal(count, 2);
  assert.match(String(message), /模型连接暂时中断，自动重试后仍未恢复/u);
});

test("a stopped request keeps its own ending", async () => {
  let agent: ReturnType<typeof createCooltoAgent> | undefined;
  mock.answer(() => agent!.cancel());
  agent = createCooltoAgent({ tools: [] }, createOpenAiCompatibleDependencies("m", mock.baseUrl, () => KEY));
  await agent.prompt("hi");
  const last = agent.getMessages().at(-1);
  assert.equal(last?.role === "assistant" && last.stopReason, "aborted");
});

test("no message is mistaken for a Coolto Credit or a stalled run further on", () => {
  for (const text of Object.values(PROVIDER_ERRORS)) {
    assert.equal(desktopErrorMessage(text), text);
    const terminal = createRunTerminal({ cancelled: false, error: new Error(text) }).message ?? "";
    assert.doesNotMatch(terminal, /Credit|连续无有效进展/u, text);
  }
});

// The error box, read aloud as an alert, showed "terminated" until the final answer replaced it.
test("a connection that drops in the middle of the answer is never shown in the network's words", async () => {
  const text = await shown((_request, response) => {
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: "Half an ans" } }] })}\n\n`);
    setTimeout(() => response.destroy(), 20);
  });
  assert.match(text, /^模型连接暂时中断/u);
});
