import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";

import { createCooltoAgent } from "../src/agent/create-agent.js";
import { createOpenAiCompatibleDependencies } from "../src/agent/openai-compatible-runtime.js";
import { answerText, answerToolCall, clearProviderEnv, startProviderMock,
  type RecordedRequest } from "./support/provider-mock-server.js";

// Every provider got DeepSeek's request: `thinking`, a 1M window and up to 65,536 output
// tokens. These tests record what a real agent run with a streamed tool call sends.
const mock = await startProviderMock();
after(() => mock.close());
beforeEach(() => { clearProviderEnv(); mock.requests.length = 0; });

const lookup = { name: "lookup", label: "lookup", description: "Looks something up",
  parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] } };

/** One user message, one streamed tool call, one final answer. */
async function runAgent(modelId: string, address: string, apiKey: string, thinkingLevel?: "high") {
  mock.answer(answerToolCall("lookup", { query: "经历 A" }), answerText("done"));
  const dependencies = createOpenAiCompatibleDependencies(modelId, address, () => apiKey);
  const calls: unknown[] = [];
  const agent = createCooltoAgent({ systemPrompt: "SYSTEM", ...(thinkingLevel ? { thinkingLevel } : {}),
    tools: [{ ...lookup, execute: async (_id: string, args: unknown) => {
      calls.push(args);
      return { content: [{ type: "text", text: "found" }], details: undefined };
    } } as never] }, dependencies);
  const run = () => agent.prompt("hi");
  await (address.includes("127.0.0.1") ? run() : mock.at(address, run));
  assert.deepEqual(calls, [{ query: "经历 A" }], "the tool call was put together from its chunks");
  assert.equal(agent.runStopError, undefined);
  assert.equal(mock.requests.length, 2);
  assert.deepEqual(mock.requests[1]!.body.messages.slice(-2).map((message) => message.role), ["assistant", "tool"]);
  return { request: mock.requests[0]!, model: dependencies.model };
}
const fields = (request: RecordedRequest) => {
  const { model: _model, messages: _messages, tools: _tools, stream, ...rest } = request.body;
  assert.equal(stream, true);
  return rest;
};
const toolFunction = (request: RecordedRequest) =>
  (request.body.tools as Array<{ function: Record<string, unknown> }>)[0]!.function;

test("DeepSeek gets exactly the request it got before", async () => {
  const { request, model } = await runAgent("deepseek-chat", "https://api.deepseek.com", "key");
  assert.equal(request.path, "/chat/completions");
  assert.equal(request.headers.authorization, "Bearer key");
  assert.equal(request.rawBody, JSON.stringify({
    model: "deepseek-chat",
    messages: [{ role: "system", content: "SYSTEM" }, { role: "user", content: [{ type: "text", text: "hi" }] }],
    stream: true, stream_options: { include_usage: true }, max_tokens: 65_536, temperature: 0.1,
    tools: [{ type: "function", function: {
      name: "lookup", description: lookup.description, parameters: lookup.parameters, strict: false } }],
    thinking: { type: "disabled" },
  }));
  assert.equal(model.contextWindow, 1_000_000);
});

test("OpenAI gets its own fields, the model's limits and no DeepSeek field", async () => {
  const { request, model } = await runAgent("gpt-4.1-mini", "https://api.openai.com/v1", "key");
  assert.equal(request.path, "/v1/chat/completions");
  assert.deepEqual(fields(request), { stream_options: { include_usage: true }, store: false,
    max_completion_tokens: 32_768, temperature: 0.1 });
  assert.equal(model.contextWindow, 1_047_576);
});

test("OpenAI reasoning models get no temperature, dated snapshots and unlisted newer ids included", async () => {
  for (const id of ["gpt-5-mini", "gpt-5-mini-2025-08-07", "gpt-9-not-listed-yet"]) {
    mock.requests.length = 0;
    const { request } = await runAgent(id, "https://api.openai.com/v1", "key");
    assert.equal(request.body.model, id);
    assert.equal("temperature" in request.body, false, id);
    assert.equal("max_tokens" in request.body, false, id);
    assert.equal("thinking" in request.body, false, id);
  }
  mock.requests.length = 0;
  const { request } = await runAgent("gpt-5.4-mini", "https://api.openai.com/v1", "key");
  assert.equal(request.body.reasoning_effort, "none", "thinking is off by default, as the catalogue spells it");
});

test("a catalogue provider gets the catalogue's fields and limits", async () => {
  const kimi = await runAgent("kimi-k2-0711-preview", "https://api.moonshot.cn/v1", "key");
  assert.deepEqual(fields(kimi.request),
    { stream_options: { include_usage: true }, max_tokens: 16_384, temperature: 0.1 });
  assert.equal("strict" in toolFunction(kimi.request), false);
  assert.equal(kimi.model.contextWindow, 131_072);

  // The general Zhipu address is not the coding one the catalogue lists, but the same host.
  mock.requests.length = 0;
  const glm = await runAgent("glm-4.7", "https://open.bigmodel.cn/api/paas/v4", "key");
  assert.equal(glm.request.path, "/api/paas/v4/chat/completions");
  assert.deepEqual(glm.request.body.thinking, { type: "disabled" });
  assert.equal(glm.model.contextWindow, 204_800);
});

test("a new model of a listed provider is asked the way that provider's other models are", async () => {
  const { request, model } = await runAgent("kimi-not-listed-yet", "https://api.moonshot.cn/v1", "key");
  assert.deepEqual(fields(request),
    { stream_options: { include_usage: true }, max_tokens: 16_384, temperature: 0.1 });
  assert.equal(model.contextWindow, 128_000);
});

for (const [name, address, modelId] of [
  ["an unknown host", "https://llm.example.com/v1", "some-model"],
  ["DashScope", "https://dashscope.aliyuncs.com/compatible-mode/v1", "qwen-plus"],
  ["SiliconFlow", "https://api.siliconflow.cn/v1", "deepseek-ai/DeepSeek-V3"],
] as const) {
  test(`${name} gets only fields every compatible server knows`, async () => {
    const { request, model } = await runAgent(modelId, address, "key", "high");
    assert.deepEqual(fields(request),
      { stream_options: { include_usage: true }, max_tokens: 16_384, temperature: 0.1 });
    assert.equal(request.body.messages[0]!.role, "system");
    assert.equal("strict" in toolFunction(request), false);
    assert.equal(model.contextWindow, 128_000);
  });
}

test("a relay is asked for OpenAI's reasoning models the way OpenAI is", async () => {
  const { request } = await runAgent("gpt-5-mini", "https://relay.example.com/v1", "key");
  assert.deepEqual(fields(request),
    { stream_options: { include_usage: true }, max_completion_tokens: 16_384 });
});

test("a local server works without a key, and gets no Authorization header", async () => {
  process.env.DEEPSEEK_API_KEY = "env-key";
  const { request } = await runAgent("qwen3:8b", mock.baseUrl, "");
  assert.equal(request.path, "/v1/chat/completions");
  assert.equal(request.headers.authorization, undefined);
  assert.deepEqual(fields(request),
    { stream_options: { include_usage: true }, max_tokens: 16_384, temperature: 0.1 });
});

test("a remote address without a key is refused before any request", async () => {
  process.env.DEEPSEEK_API_KEY = "env-key";
  for (const address of ["https://llm.example.com/v1", "https://api.deepseek.com", "http://203.0.113.9:11434/v1"]) {
    const { model, models, streamFn } = createOpenAiCompatibleDependencies("m", address, () => " ");
    await mock.at(address, async () => {
      const context = { messages: [{ role: "user" as const, content: "hi", timestamp: 1 }] };
      // A caller's leftover key belongs to an earlier address and is not used either.
      for (const message of [await (await streamFn(model, context, { apiKey: "old-key" })).result(),
        await models!.completeSimple(model, context)]) {
        assert.equal(message.stopReason, "error");
        assert.equal(message.errorMessage, "尚未配置 AI 模型接口，请在「设置 → AI 接口」填写接口地址、模型名和 API Key。");
      }
    });
  }
  assert.equal(mock.requests.length, 0);
});

// Someone who runs Ollama on another computer had to type any few characters as a key.
test("a model server in the local network is used without a key, and without the placeholder", async () => {
  process.env.DEEPSEEK_API_KEY = "env-key";
  const address = "http://192.168.1.20:11434/v1";
  const { model, streamFn } = createOpenAiCompatibleDependencies("m", address, () => "");
  await mock.at(address, async () => {
    const context = { messages: [{ role: "user" as const, content: "hi", timestamp: 1 }] };
    assert.equal((await (await streamFn(model, context, {})).result()).stopReason, "stop");
  });
  assert.equal(mock.requests[0]!.headers.authorization, undefined);
});

test("the reply limit stays well inside the window and LLM_MAX_TOKENS overrides it", async () => {
  const limits = (id: string, address: string) => {
    const { contextWindow, maxTokens } = createOpenAiCompatibleDependencies(id, address, () => "k").model;
    return [contextWindow, maxTokens];
  };
  // The catalogue lists the same number for both limits of these two.
  assert.deepEqual(limits("kimi-k2.5", "https://api.moonshot.cn/v1"), [262_144, 65_536]);
  assert.deepEqual(limits("gpt-4", "https://api.openai.com/v1"), [8_192, 2_048]);
  process.env.LLM_MAX_TOKENS = "32000";
  assert.deepEqual(limits("m", "https://llm.example.com/v1"), [128_000, 32_000]);
  assert.deepEqual(limits("deepseek-chat", "https://api.deepseek.com"), [1_000_000, 32_000]);
  const { request } = await runAgent("m", mock.baseUrl, "k");
  assert.equal(request.body.max_tokens, 32_000);
  process.env.LLM_MAX_TOKENS = "999999";
  assert.deepEqual(limits("m", "https://llm.example.com/v1"), [128_000, 64_000]);
});
