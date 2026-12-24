import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";

import { modelConcern } from "../src/agent/provider-model-names.js";
import { resolveProviderModel } from "../src/agent/provider-model.js";
import { forgetLearnedParameters } from "../src/agent/provider-parameter-retry.js";
import { suggestedModels } from "../src/desktop/renderer/src/settings/model-choice.js";
import { presetById, presetFor, providerName } from "../src/desktop/renderer/src/settings/ai-provider-presets.js";
import { answerError, clearProviderEnv, startProviderMock, type MockAnswer } from "./support/provider-mock-server.js";
import { LOOKUP, replayChat } from "./support/provider-replay-chat.js";
import { replay } from "./support/provider-replays.js";

// What the providers' documentation said on 2026-12-25, and what the app does about it.
const mock = await startProviderMock();
after(() => mock.close());
beforeEach(() => { clearProviderEnv(); mock.requests.length = 0; forgetLearnedParameters(); });

test("MiniMax in China is offered at its new host, and a saved old address keeps its name", () => {
  const preset = presetById("minimax")!;
  assert.equal(preset.baseUrl, "https://api.minimax.cn/v1");
  for (const address of [preset.baseUrl, "https://api.minimaxi.com/v1"]) {
    assert.equal(presetFor(address), "minimax");
    assert.equal(providerName(address), "MiniMax");
    assert.deepEqual(suggestedModels(address, ["MiniMax-M4", "MiniMax-M3.1-Flash"]), ["MiniMax-M3.1-Flash", "MiniMax-M4"]);
    assert.deepEqual(resolveProviderModel("MiniMax-M3", address, {}).model.compat,
      resolveProviderModel("MiniMax-M3", "https://api.minimaxi.com/v1", {}).model.compat);
  }
});

test("a new Claude model is asked without a temperature from the first request", () => {
  assert.equal(resolveProviderModel("claude-haiku-5-5", "https://api.anthropic.com/v1", {}).acceptsTemperature, false);
});

test("Aliyun is asked to stream the tool calls of its GLM models, on a workspace's host too", () => {
  for (const host of ["https://dashscope.aliyuncs.com", "https://ws-1.cn-beijing.maas.aliyuncs.com"]) {
    const compat = (id: string) => resolveProviderModel(id, `${host}/compatible-mode/v1`, {}).model.compat as { zaiToolStream?: boolean };
    assert.equal(compat("glm-5.2").zaiToolStream, true);
    assert.equal(compat("qwen3.7-plus").zaiToolStream, undefined);
  }
  assert.deepEqual(suggestedModels("https://ws-1.cn-beijing.maas.aliyuncs.com/compatible-mode/v1",
    ["qwen3.8-flash", "qwen3.7-plus"]), ["qwen3.7-plus", "qwen3.8-flash"]);
});

test("GPT-6 Luna and Sol are asked with reasoning off, the only way their tools work here", async () => {
  for (const model of ["gpt-6-luna", "gpt-6-sol"]) {
    mock.requests.length = 0;
    const chat = replayChat(mock, { address: "https://api.openai.com/v1", model });
    await chat.ask("你好", replay("openai", { text: "好。" }));
    assert.equal(mock.requests[0]!.body.reasoning_effort, "none", model);
  }
});

test("a model OpenAI keeps tools from is not suggested", () => {
  assert.deepEqual(suggestedModels("https://api.openai.com/v1", ["gpt-6-luna", "gpt-6.1-terra", "gpt-5.6-terra"]),
    ["gpt-6-luna", "gpt-5.6-terra"]);
});

test("MiniMax is sent no temperature, as it sets its own", () => {
  for (const host of ["api.minimax.cn", "api.minimaxi.com", "api.minimax.io"]) {
    for (const id of ["MiniMax-M3", "MiniMax-M4"]) {
      assert.equal(resolveProviderModel(id, `https://${host}/v1`, {}).acceptsTemperature, false);
    }
  }
});

test("a model that will not do is named, and the others are not", () => {
  const openai = "https://api.openai.com/v1";
  assert.equal(modelConcern("https://relay.example/v1", "text-embedding-3-small"), "notChat");
  assert.equal(modelConcern(openai, "gpt-image-2.6-flare"), "notChat");
  assert.equal(modelConcern(openai, "gpt-6.3-astra"), "noTools");
  assert.equal(modelConcern(openai, "gpt-6.2-sol"), "noTools");
  assert.equal(modelConcern(openai, "gpt-6.1-terra"), "noTools");
  assert.equal(modelConcern("https://api.moonshot.cn/v1", "moonshot-v1-8k"), "smallWindow");
  for (const id of ["gpt-6-luna", "gpt-6-sol", "gpt-5.6-terra", "deepseek-flash", "qwen3.7-plus", "claude-haiku-5-5", "kimi-k3",
    "glm-5.3-flash", "ernie-speed-128k", "moonshot-v1-128k", "gemini-3.8-flash", "hy4-flash", ""]) {
    assert.equal(modelConcern(openai, id), undefined, id);
  }
});

/** Kimi K3 and DeepSeek in thinking mode refuse a tool call whose reasoning field is missing. */
const strict = (next: MockAnswer): MockAnswer => (request, response) => {
  const missing = (request.body.messages as Array<{ tool_calls?: unknown; reasoning_content?: unknown }>)
    .some((message) => message.tool_calls && message.reasoning_content === undefined);
  return (missing ? answerError(400, { error: { type: "invalid_request_error",
    message: "thinking is enabled but reasoning_content is missing in assistant tool call message at index 2" } }) : next)(request, response);
};

test("a thinking model that wants its reasoning field is refused once, not in every round", async () => {
  const chat = replayChat(mock, { address: "https://api.moonshot.cn/v1", model: "kimi-k3.1-pro" });
  const calls = (query: string) => strict(replay("moonshot", { reasoning: "先查。", calls: [{ name: LOOKUP, args: { query } }] }));
  const { error, answer } = await chat.ask("查两次", calls("a"), calls("a"), calls("b"),
    strict(replay("moonshot", { text: "查到了。" })));
  assert.deepEqual([error, answer, chat.executed.length], ["", "查到了。", 2]);
  assert.equal(mock.requests.length, 4, "three rounds and the one refusal");
});
