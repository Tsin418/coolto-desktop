import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";

import { forgetLearnedParameters } from "../src/agent/provider-parameter-retry.js";
import { PROVIDER_ERRORS } from "../src/agent/provider-error-message.js";
import { answerError, answerText, clearProviderEnv, startProviderMock, type MockAnswer } from "./support/provider-mock-server.js";
import { assertSoundHistory, LOOKUP, replayChat, SAVE } from "./support/provider-replay-chat.js";
import { chunk, DONE, event, stream } from "./support/provider-replays.js";

// A second set of replays, written after the adapters were: services and relays that the first
// set does not name (Volcengine Ark, Mistral, Groq, Azure, xAI, llama.cpp, One API and others).
const mock = await startProviderMock();
after(() => mock.close());
beforeEach(() => { clearProviderEnv(); mock.requests.length = 0; forgetLearnedParameters(); });

const done = answerText("好了");
const HELLO = "建议先投第二个岗位 🙂";
const ONE = { query: "订单 \\ \"系统\"" };
const TWO = { query: "b" };
const text = (args: object) => JSON.stringify(args);
const plain = (delta: object, reason?: string, more: object = {}) =>
  event({ id: "c", object: "chat.completion.chunk", model: "m", choices: [{ index: 0, delta, ...(reason ? { finish_reason: reason } : {}) }], ...more });

const CALLS: Array<[string, string[], unknown[]]> = [
  ["Mistral: whole calls next to the finish_reason", [plain({ role: "assistant", content: "" }), plain({ content: "", tool_calls: [
    { id: "D681PevKs", index: 0, function: { name: LOOKUP, arguments: text(ONE) } },
    { id: "aB3kPz0Qx", index: 1, function: { name: LOOKUP, arguments: text(TWO) } }] }, "tool_calls", { usage: { prompt_tokens: 1, completion_tokens: 1 } }), DONE], [ONE, TWO]],
  ["Gemini through a relay: no index and empty ids", [plain({ tool_calls: [
    { id: "", type: "function", function: { name: LOOKUP, arguments: text(ONE) } },
    { id: "", type: "function", function: { name: LOOKUP, arguments: text(TWO) } }] }), plain({}, "stop"), DONE], [ONE, TWO]],
  ["xAI: reasoning, then one whole call", [plain({ role: "assistant", reasoning_content: "Thinking... " }),
    plain({ tool_calls: [{ index: 0, id: "call_81", type: "function", function: { name: LOOKUP, arguments: text(ONE) } }] }), plain({}, "tool_calls"), DONE], [ONE]],
  ["Anthropic behind a relay: indexes start at 1", [plain({ content: "" }),
    plain({ tool_calls: [{ index: 1, id: "toolu_01", type: "function", function: { name: LOOKUP, arguments: "" } }] }),
    plain({ tool_calls: [{ index: 1, function: { arguments: text(ONE).slice(0, 9) } }] }),
    plain({ tool_calls: [{ index: 1, function: { arguments: text(ONE).slice(9) } }] }), plain({}, "tool_use"), DONE], [ONE]],
  ["a relay sends {} before the real arguments", [plain({ tool_calls: [{ index: 0, id: "t1", type: "function", function: { name: LOOKUP, arguments: "{}" } }] }),
    plain({ tool_calls: [{ index: 0, function: { arguments: text(ONE) } }] }), plain({}, "tool_calls"), DONE], [ONE]],
  ["arguments as text inside text", [plain({ tool_calls: [{ index: 0, id: "t1", type: "function",
    function: { name: LOOKUP, arguments: JSON.stringify(text(ONE)) } }] }), plain({}, "tool_calls"), DONE], [ONE]],
  ["pieces of two calls take turns", [plain({ tool_calls: [{ index: 0, id: "a1", function: { name: LOOKUP, arguments: '{"query":' } }] }),
    plain({ tool_calls: [{ index: 1, id: "a2", function: { name: LOOKUP, arguments: '{"query":' } }] }),
    plain({ tool_calls: [{ index: 0, function: { arguments: `${JSON.stringify(ONE.query)}}` } }, { index: 1, function: { arguments: '"b"}' } }] }),
    plain({}, "tool_calls"), DONE], [ONE, TWO]],
  ["a call without arguments, then one with", [plain({ tool_calls: [{ index: 0, id: "b1", function: { name: SAVE, arguments: "" } }] }),
    plain({ tool_calls: [{ index: 0, id: "b2", function: { name: LOOKUP, arguments: text(TWO) } }] }), plain({}, "tool_calls"), DONE], [{}, TWO]],
];
for (const [name, events, expected] of CALLS) {
  test(`tool call: ${name}`, async () => {
    const chat = replayChat(mock);
    const { error, answer } = await chat.ask("查一下", stream(events), done);
    assert.deepEqual([error, answer, chat.executed.map(({ args }) => args)], ["", "好了", expected]);
    assertSoundHistory(mock);
  });
}

const pieces = (value: string) => (value.match(/[\s\S]{1,4}/gu) ?? []).map((content) => plain({ content }));
const ANSWERS: Array<[string, MockAnswer]> = [
  ["Azure: a first chunk about filters without choices", stream([event({ choices: [], prompt_filter_results: [{ prompt_index: 0 }] }), ...pieces(HELLO), plain({}, "stop"), DONE])],
  ["Mistral: reasoning as a part of the content", stream([plain({ content: [{ type: "thinking", thinking: [{ type: "text", text: "想一想" }] }] }), ...pieces(HELLO), plain({}, "stop"), DONE])],
  ["Groq: usage in a field of its own", stream([...pieces(HELLO), plain({}, "stop", { x_groq: { id: "req", usage: { prompt_tokens: 3 } } }), DONE])],
  ["One API: data without a space, text/plain, CR line ends", stream([...pieces(HELLO), plain({}, "stop"), DONE].map((item) => item.replace("data: ", "data:").replaceAll("\n", "\r")), { contentType: "text/plain" })],
  ["event stream labelled as JSON", stream([...pieces(HELLO), plain({}, "stop"), DONE], { contentType: "application/json" })],
  ["delta null in the last chunk", stream([...pieces(HELLO), event({ choices: [{ index: 0, delta: null, finish_reason: "stop" }] }), DONE])],
  ["the last words share a chunk with the finish_reason", stream([plain({ content: HELLO.slice(0, 5) }), plain({ content: HELLO.slice(5) }, "stop"), DONE])],
  ["a BOM at the start and one byte at a time", stream([`\uFEFF${plain({ content: HELLO })}`, plain({}, "stop"), DONE], { bytes: 1 })],
  ["reasoning in tags without a line break after them", stream([...pieces(`<think>查两份资料。</think>${HELLO}`), plain({}, "stop"), DONE])],
  ["reasoning in its own field and an empty block in the text", stream([plain({ reasoning_content: "想" }), ...pieces(`<think>\n\n</think>\n\n${HELLO}`), plain({}, "stop"), DONE])],
  ["the server keeps the connection open after [DONE]", async (_request, response) => {
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.write([...pieces(HELLO), plain({}, "stop"), DONE].join(""));
  }],
  ["an answer with a JSON example", stream([...pieces(HELLO), plain({}, "stop"), DONE])],
];
for (const [name, answer] of ANSWERS) {
  test(`answer: ${name}`, { timeout: 8_000 }, async () => {
    const chat = replayChat(mock);
    assert.deepEqual(await chat.ask("你好", answer), { live: HELLO, answer: HELLO, error: "" });
    assert.equal(mock.requests.length, 1);
  });
}

test("JSON, code and tags that are part of an answer stay in it", async () => {
  for (const answer of ["可以这样写：\n\n```json\n{\"name\": \"张三\", \"skills\": [\"Go\"]}\n```\n改好后再发给我。", "{\"name\": \"张三\"}",
    "[1, 2, 3]", "a < b，数组写作 [T]，标签写作 <tool>。", "```ts\nconst lookup = 1;\n```", "- [ ] 待办\n- [x] 完成"]) {
    assert.deepEqual(await replayChat(mock).ask("给个例子", stream([...pieces(answer), plain({}, "stop"), DONE])), { live: answer, answer, error: "" });
  }
});

type Reason = keyof typeof PROVIDER_ERRORS;
const said = (status: number, message: string, extra: object = {}) => answerError(status, { error: { message, ...extra } });
const REFUSALS: Array<[string, Reason[], MockAnswer]> = [
  ["Volcengine: overdue", ["quota"], said(403, "The request failed because your account has an overdue balance. Request id: 0217", { code: "AccountOverdueError", type: "Forbidden" })],
  ["Volcengine: model not activated", ["modelNotFound", "forbidden"], said(404, "Your account 21000 has not activated the model doubao-x-1.6. Please activate the model service in the Ark Console.", { code: "ModelNotOpen", type: "NotFound" })],
  ["Azure: content management policy", ["contentBlocked"], said(400, "The response was filtered due to the prompt triggering Azure OpenAI's content management policy.", { code: "content_filter" })],
  ["Azure: deployment", ["modelNotFound"], said(404, "The API deployment for this resource does not exist.", { code: "DeploymentNotFound" })],
  ["Groq: more tokens than a minute allows", ["contextTooLong", "rateLimited"], said(413, "Request too large for model `x-8b` on tokens per minute (TPM): Limit 6000, Requested 25210, please reduce your message size and try again.", { type: "tokens", code: "rate_limit_exceeded" })],
  ["Groq: the model failed to write a call", ["toolCallAsText"], said(400, "Failed to call a function. Please adjust your prompt. See 'failed_generation' for more details.", { code: "tool_use_failed", failed_generation: "<function=lookup{}" })],
  ["Mistral: unauthorized", ["keyRejected"], answerError(401, { detail: "Unauthorized" })],
  ["Moonshot: model or permission", ["modelNotFound"], said(404, "Not found the model kimi-k9.1 or Permission denied", { type: "resource_not_found_error" })],
  ["New API: no channel for the model", ["modelNotFound"], said(400, "当前分组 default 下对于模型 gpt-9.1 无可用渠道 (request id: 2026)", { type: "new_api_error" })],
  ["New API: quota of the user", ["quota"], said(403, "用户额度不足, 剩余额度: ¥0.000000 (request id: 2026)", { type: "new_api_error", code: "insufficient_user_quota" })],
  ["New API: quota of the key", ["quota"], said(403, "该令牌额度已用尽 (request id: 2026)", { type: "new_api_error" })],
  ["OpenAI: slow down, with a link to billing", ["rateLimited"], said(429, "Rate limit reached for x in organization org-1 on requests per min. Limit: 3 / min. Please try again in 80s. Visit https://platform.openai.com/account/billing to add a payment method.", { code: "rate_limit_exceeded" })],
  ["OpenRouter: more credits or fewer tokens", ["quota"], said(402, "This request requires more credits, or fewer max_tokens. You requested up to 16384 tokens, but can only afford 1200.", { code: 402 })],
  ["OpenRouter: data policy", ["forbidden"], said(404, "No endpoints found matching your data policy (Free model training). Configure: https://openrouter.ai/settings/privacy", { code: 404 })],
  ["llama.cpp: context inside the stream", ["contextTooLong"], stream([event({ error: { code: 400, message: "the request exceeds the available context size, try increasing it", type: "exceed_context_size_error" } })])],
  ["SiliconFlow: overloaded inside the stream", ["interrupted", "serverError"], stream([plain({ content: "先" }), event({ code: 50505, message: "Model service overloaded. Please try again later.", data: null })])],
  ["Anthropic behind a relay: overloaded inside the stream", ["interrupted", "serverError"], stream([event({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } })])],
  ["Cloudflare: a challenge page", ["forbidden"], answerError(403, "<!DOCTYPE html><html><title>Just a moment...</title></html>", "text/html")],
  ["FastAPI: another path", ["addressNotFound"], answerError(404, { detail: "Not Found" })],
];
for (const [name, reasons, answer] of REFUSALS) {
  test(`refused: ${name}`, { timeout: 10_000 }, async () => {
    const chat = replayChat(mock);
    const { error } = await chat.ask("你好", answer);
    const [sentence = "", ...detail] = error.split("\n");
    assert.ok(reasons.some((reason) => sentence === PROVIDER_ERRORS[reason]), error);
    assert.doesNotMatch(detail.join("\n"), /[{}<]|\[object/u);
    assert.equal((await chat.ask("再试一次", done)).answer, "好了");
  });
}

// Written after the fixes for the cases above.
const THIRD: Array<[string, Reason[], MockAnswer]> = [
  ["Together: unknown model", ["modelNotFound"], said(404, "Unable to access model acme/Llama-4.2-8B. Please visit https://api.together.ai/models to view the list of supported models.", { type: "invalid_request_error", code: "model_not_available" })],
  ["Fireworks: unknown model", ["modelNotFound"], said(404, "Model not found, inaccessible, and/or not deployed", { code: "NOT_FOUND" })],
  ["Hunyuan: balance", ["quota"], said(400, "资源包余量已用尽，请购买资源包或开通后付费。", { code: "ResourceInsufficient.ChargeResourceExhaust" })],
  ["Qianfan: requests per minute", ["rateLimited"], said(429, "Rate limit reached for RPM", { code: "rpm_rate_limit_exceeded" })],
  ["Qianfan: key", ["keyRejected"], said(401, "invalid_iam_token", { code: "invalid_iam_token" })],
  ["DeepSeek: busy", ["serverError"], said(503, "Service is too busy. We advise users to temporarily switch to alternative LLM API service providers.", { type: "service_unavailable_error" })],
  ["StepFun: input too long", ["contextTooLong"], said(400, "Input tokens 40210 exceeds model context window 32768", { type: "invalid_request_error" })],
  ["Perplexity: tools", ["toolsUnsupported"], said(400, "Tool calling is not supported for this model.", { type: "invalid_request" })],
  ["text-generation-webui: no model", ["modelNotFound"], said(400, "No model is loaded.", {})],
  ["llamafile: grammar", ["badRequest"], said(400, "Failed to parse grammar", { type: "invalid_request_error" })],
];
for (const [name, reasons, answer] of THIRD) {
  test(`refused, third set: ${name}`, { timeout: 10_000 }, async () => {
    const [sentence = ""] = (await replayChat(mock).ask("你好", answer)).error.split("\n");
    assert.ok(reasons.some((reason) => sentence === PROVIDER_ERRORS[reason]), sentence);
  });
}
