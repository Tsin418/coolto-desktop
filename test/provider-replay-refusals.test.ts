import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";

import { forgetLearnedParameters } from "../src/agent/provider-parameter-retry.js";
import { PROVIDER_ERRORS } from "../src/agent/provider-error-message.js";
import { setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";
import { answerError, answerText, clearProviderEnv, startProviderMock, type MockAnswer } from "./support/provider-mock-server.js";
import { LOOKUP, replayChat } from "./support/provider-replay-chat.js";
import { chunk, DONE, event, replay, stream } from "./support/provider-replays.js";

// What each service says when it refuses, in its own words. The user has to learn the cause in
// one sentence of their language, and the next message has to work.
const mock = await startProviderMock();
after(() => mock.close());
beforeEach(() => { clearProviderEnv(); mock.requests.length = 0; forgetLearnedParameters(); });

type Reason = keyof typeof PROVIDER_ERRORS;
const said = (status: number, message: string, extra: object = {}) => answerError(status, { error: { message, ...extra } });
const bare = (status: number, body: object | string, type?: string) => answerError(status, body, type);
const inside = (...events: string[]): MockAnswer => stream(events);
const text = chunk({ content: "先说第一点。" });

const REFUSALS: Array<[string, Reason, MockAnswer]> = [
  ["Ollama: a model that is not there", "modelNotFound", said(404, 'model "llama3.2" not found, try pulling it first', { type: "not_found_error" })],
  ["Ollama: newer wording", "modelNotFound", said(404, "model 'qwen2.5:7b' not found")],
  ["Ollama: no tools", "toolsUnsupported", said(400, "registry.ollama.ai/library/gemma3:4b does not support tools", { type: "api_error" })],
  ["Ollama: out of memory", "serverError", said(500, "model requires more system memory (9.1 GiB) than is available (5.2 GiB)")],
  ["vLLM: another name than it was started with", "modelNotFound", bare(404, { object: "error", message: "The model `Qwen/Qwen2.5-7B` does not exist.", type: "NotFoundError", param: null, code: 404 })],
  ["vLLM: started without tool calls", "toolsUnsupported", bare(400, { object: "error", message: "\"auto\" tool choice requires --enable-auto-tool-choice and --tool-call-parser to be set", type: "BadRequestError", param: null, code: 400 })],
  ["vLLM: error object without the error key inside the stream", "contextTooLong", inside(event({ object: "error", message: "This model's maximum context length is 8192 tokens. However, you requested 40000 tokens.", type: "BadRequestError", code: 400 }), DONE)],
  ["LM Studio: a path that does not exist, with status 200", "addressNotFound", bare(200, { error: "Unexpected endpoint or method. (POST /chat/completions)" })],
  ["LM Studio: no model loaded", "modelNotFound", said(404, "No models loaded. Please load a model in the developer page or use the `lms load` command.", { code: "model_not_found" })],
  ["LM Studio: the prompt does not fit, inside the stream", "contextTooLong", inside(`event: error\n${event({ error: { message: "The number of tokens to keep from the initial prompt is greater than the context length. Try to load the model with a larger context length" } })}`)],
  ["DeepSeek: balance", "quota", said(402, "Insufficient Balance", { type: "unknown_error", code: "invalid_request_error" })],
  ["DashScope: arrears", "quota", said(400, "Access denied, please make sure your account is in good standing.", { code: "Arrearage" })],
  ["DashScope: tokens per minute", "rateLimited", said(429, "Allocated quota exceeded, please increase your quota limit.", { code: "insufficient_quota" })],
  ["DashScope: input too long", "contextTooLong", said(400, "<400> InternalError.Algo.InvalidParameter: Range of input length should be [1, 129024]", { code: "invalid_parameter_error" })],
  ["DashScope: content check before the answer", "contentBlocked", said(400, "Input data may contain inappropriate content.", { code: "data_inspection_failed" })],
  ["DashScope: content check inside the answer", "contentBlocked", inside(text, event({ error: { code: "data_inspection_failed", message: "Output data may contain inappropriate content." } }))],
  ["Kimi: high risk", "contentBlocked", said(400, "The request was rejected because it was considered high risk", { type: "content_filter" })],
  ["Kimi: balance", "quota", said(429, "Account balance is insufficient or the account has been disabled", { type: "exceeded_current_quota_error" })],
  ["Kimi: too long", "contextTooLong", said(400, "Input token length too long", { type: "invalid_request_error" })],
  ["Kimi: too many requests", "rateLimited", said(429, "Organization-level RPM limit reached", { type: "rate_limit_reached_error" })],
  ["GLM: arrears", "quota", said(429, "您的账户已欠费，请充值后重试。", { code: "1113" })],
  ["GLM: too long", "contextTooLong", said(400, "Prompt 超长", { code: "1261" })],
  ["GLM: unsafe content", "contentBlocked", said(400, "系统检测到输入或生成内容可能包含不安全或敏感内容，请您避免输入易产生敏感内容的提示语，感谢您的配合。", { code: "1301" })],
  ["GLM: finish_reason sensitive", "contentBlocked", inside(text, chunk({}, "sensitive"), DONE)],
  ["GLM: finish_reason model_context_window_exceeded", "contextTooLong", inside(chunk({}, "model_context_window_exceeded"), DONE)],
  ["OpenAI: content_filter", "contentBlocked", inside(text, chunk({}, "content_filter"), DONE)],
  ["OpenAI: region", "forbidden", said(403, "Country, region, or territory not supported", { code: "unsupported_country_region_territory" })],
  ["MiniMax: a refused key with status 200", "keyRejected", bare(200, { id: "", choices: null, base_resp: { status_code: 1004, status_msg: "login fail: Please carry the API secret key in the 'Authorization' field of the request header" } })],
  ["MiniMax: balance inside the stream", "quota", inside(event({ id: "", choices: null, base_resp: { status_code: 1008, status_msg: "insufficient balance" } }))],
  ["MiniMax: too many requests, status 200", "rateLimited", bare(200, { choices: null, base_resp: { status_code: 1002, status_msg: "rate limit exceeded(RPM)" } })],
  ["SiliconFlow: an error without the error key", "modelNotFound", bare(400, { code: 20012, message: "Model does not exist. Please check it carefully.", data: null })],
  ["SiliconFlow: balance", "quota", bare(403, { code: 30001, message: "Sorry, your account balance is insufficient", data: null })],
  ["SiliconFlow: a key as plain text", "keyRejected", bare(401, "\"Invalid token\"")],
  ["OpenRouter: no tools", "toolsUnsupported", said(404, "No endpoints found that support tool use. To learn more about provider routing, visit: https://openrouter.ai/docs/provider-routing", { code: 404 })],
  ["OpenRouter: unknown model", "modelNotFound", said(400, "acme/llama-3.9 is not a valid model ID", { code: 400 })],
  ["OpenRouter: no provider for the model", "modelNotFound", said(404, "No endpoints found for acme/llama-3.9.", { code: 404 })],
  ["OpenRouter: moderation", "contentBlocked", said(403, "acme/x-1 requires moderation on Upstream. Your input was flagged for \"violence\".", { code: 403, metadata: { reasons: ["violence"], flagged_input: "…" } })],
  ["Gemini: a refused key as 400 in a list", "keyRejected", bare(400, [{ error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } }])],
  ["Gemini: region", "forbidden", bare(400, [{ error: { code: 400, message: "User location is not supported for the API use.", status: "FAILED_PRECONDITION" } }])],
  ["Gemini: unknown model", "modelNotFound", bare(404, [{ error: { code: 404, message: "models/gemini-9.5-pro is not found for API version v1main, or is not supported for generateContent.", status: "NOT_FOUND" } }])],
  ["Gemini: requests per minute", "rateLimited", bare(429, [{ error: { code: 429, message: "You exceeded your current quota, please check your plan and billing details.\nPlease retry in 71.2s.", status: "RESOURCE_EXHAUSTED" } }])],
  ["a proxy: request body too large", "contextTooLong", bare(413, "<html><head><title>413 Request Entity Too Large</title></head></html>", "text/html")],
  ["a proxy: bad gateway page", "serverError", bare(502, "<html><head><title>502 Bad Gateway</title></head><body>nginx</body></html>", "text/html")],
  ["a gateway time-out page", "serverError", bare(504, "<html><head><title>504 Gateway Time-out</title></head></html>", "text/html")],
  ["Claude: no credit", "quota", bare(400, { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } })],
  ["Claude: the spend limit the user set", "quota", said(400, "You have reached your specified API usage limits.", { type: "invalid_request_error" })],
  ["DashScope: the free allowance only", "quota", said(403, "The free tier of the model has been exhausted.", { code: "AllocationQuota.FreeTierOnly" })],
  ["DashScope: the free allowance is gone", "quota", said(429, "Free allocated quota exceeded.", { code: "insufficient_quota" })],
  ["DashScope: its content check is down", "serverError", said(502, "An internal error occurred.", { code: "internal_error.data_inspection" })],
  ["Ark: the free trial is used up", "quota", said(429, "Your account has exhausted its free trial quota", { code: "QuotaExceeded" })],
  ["Ark: sensitive input", "contentBlocked", said(400, "The request failed because the input text may contain sensitive information.", { code: "SensitiveContentDetected" })],
  ["Qianfan: unsafe content", "contentBlocked", said(403, "the content of system field is invalid", { code: "unsafe_request", type: "invalid_request_error" })],
  ["Qianfan: overdue", "quota", said(403, "Access denied due to overdue account", { code: "account_overdue", type: "access_denied" })],
  ["OpenRouter: the limit of the key", "quota", said(403, "Key limit exceeded (total limit).", { code: 403 })],
  ["MiniMax: no credit, status 200", "quota", bare(200, { choices: null, base_resp: { status_code: 2053, status_msg: "insufficient credits" } })],
  ["MiniMax: too many at once, status 200", "rateLimited", bare(200, { choices: null, base_resp: { status_code: 1045, status_msg: "concurrent task limit exceeded" } })],
  ["MiniMax: a model the key has no access to", "modelNotFound", bare(200, { choices: null, base_resp: { status_code: 2022, status_msg: "model does not exist or no access" } })],
];
for (const [name, reason, answer] of REFUSALS) {
  test(`refused: ${name}`, async () => {
    const chat = replayChat(mock);
    const { error } = await chat.ask("你好", answer);
    const [sentence = "", ...detail] = error.split("\n");
    assert.equal(sentence, PROVIDER_ERRORS[reason], error);
    assert.doesNotMatch(detail.join("\n"), /[{}<]|\[object/u, "no raw JSON or HTML");
    setLocale("en-US");
    try { assert.doesNotMatch(translate(sentence), /\p{Script=Han}/u, "there is an English sentence"); } finally { setLocale("zh-CN"); }
    assert.equal((await chat.ask("再试一次", answerText("好了"))).answer, "好了");
  });
}

const BROKEN: Array<[string, MockAnswer]> = [
  ["the connection is cut", stream([text], { cut: true })],
  ["the stream just ends", stream([text])],
  ["OpenRouter: the provider failed while answering", inside(text, event({ id: "gen-1", object: "chat.completion.chunk",
    error: { code: 502, message: "Provider disconnected unexpectedly", metadata: { error_type: "provider_unavailable" } },
    choices: [{ index: 0, delta: { content: "" }, finish_reason: "error" }] }))],
  ["GLM: finish_reason network_error", inside(text, chunk({}, "network_error"), DONE)],
  ["DeepSeek: finish_reason insufficient_system_resource", inside(text, chunk({}, "insufficient_system_resource"), DONE)],
];
for (const [name, broken] of BROKEN) {
  test(`an answer that breaks off is asked for once more: ${name}`, async () => {
    const chat = replayChat(mock);
    const call = replay("openai", { calls: [{ name: LOOKUP, args: { query: "a" } }] });
    const { error, answer } = await chat.ask("你好", call, broken, answerText("完整的回答"));
    assert.deepEqual([error, answer, chat.executed.length, mock.requests.length], ["", "完整的回答", 1, 3]);
    mock.requests.length = 0;
    const again = await chat.ask("你好", broken);
    assert.match(again.error, /自动重试后仍未恢复|回答途中出错/u);
    assert.equal(mock.requests.length, 2);
  });
}

test("a short limit on requests is waited out; a spent quota is not", async () => {
  const busy = (header?: string, message = "Rate limit reached for requests"): MockAnswer => (_request, response) => {
    response.writeHead(429, { "content-type": "application/json", ...(header ? { "retry-after": header } : {}) });
    response.end(JSON.stringify({ error: { message } }));
  };
  for (const answer of [busy("0"), busy(), busy(undefined, "RPM limit reached, please try again after 1 seconds"),
    bare(503, { error: { message: "The model is overloaded. Please try again later." } })]) {
    mock.requests.length = 0;
    assert.deepEqual((await replayChat(mock).ask("你好", answer, answerText("好了"))).answer, "好了");
    assert.equal(mock.requests.length, 2);
  }
  for (const answer of [busy("600"), said(429, "You exceeded your current quota", { code: "insufficient_quota" })]) {
    mock.requests.length = 0;
    assert.notEqual((await replayChat(mock).ask("你好", answer)).error, "");
    assert.equal(mock.requests.length, 1, "waiting ten minutes, or for money, helps nobody");
  }
});

test("a model that may not be forced to call a tool is asked without that", async () => {
  const { createOpenAiCompatibleDependencies } = await import("../src/agent/openai-compatible-runtime.js");
  for (const message of ["The tool_choice parameter does not support being set to required or object in thinking mode",
    "tool_choice is one of the strings that should be [\"none\", \"auto\"]", "tool_choice 'required' is incompatible with thinking enabled"]) {
    mock.requests.length = 0;
    forgetLearnedParameters();
    mock.answer((request, response) => ("tool_choice" in request.body ? said(400, message) : answerText("好了"))(request, response));
    const { model, streamFn } = createOpenAiCompatibleDependencies("some-model", mock.baseUrl, () => "test-key");
    const result = await (await streamFn(model, { messages: [{ role: "user", content: "x", timestamp: 1 }],
      tools: [{ name: "t", description: "t", parameters: { type: "object", properties: {} } as never }] },
    { toolChoice: "required" } as never)).result();
    assert.deepEqual([result.stopReason, mock.requests.length], ["stop", 2], message);
  }
});
