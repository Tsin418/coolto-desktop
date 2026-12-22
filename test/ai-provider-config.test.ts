import assert from "node:assert/strict";
import test from "node:test";

import {
  normalizeAiProviderConfig,
  readAiProviderFromEnv,
  toAiProviderPublicView,
} from "../src/ai-provider-config.js";
import {
  setAiProviderOverride,
  resolveAiProviderConfig,
} from "../src/ai-provider-runtime.js";
import {
  createOpenAiCompatibleDependencies,
  OPENAI_COMPAT_MAX_TOKENS_CEILING,
  resolveOpenAiCompatMaxTokens,
} from "../src/agent/openai-compatible-runtime.js";

test("AI provider env aliases never leak the raw key in the public view", () => {
  const fromEnv = readAiProviderFromEnv({
    OPENAI_BASE_URL: "https://api.openai.com/v1",
    OPENAI_API_KEY: "sk-test",
    COOLTO_MODEL: "gpt-4.1-mini",
  });
  const config = normalizeAiProviderConfig(fromEnv);
  assert.equal(config.baseUrl, "https://api.openai.com/v1");
  assert.equal(config.apiKey, "sk-test");
  assert.deepEqual(toAiProviderPublicView(config), {
    baseUrl: "https://api.openai.com/v1",
    modelId: "gpt-4.1-mini",
    hasApiKey: true,
  });
});

test("stored override wins over env and OpenAI-compatible runtime uses that base URL", () => {
  setAiProviderOverride({
    baseUrl: "https://llm.local/v1",
    apiKey: "local-key",
    modelId: "local-model",
  });
  try {
    const resolved = resolveAiProviderConfig({ DEEPSEEK_API_KEY: "env-key" });
    assert.equal(resolved.baseUrl, "https://llm.local/v1");
    assert.equal(resolved.apiKey, "local-key");
    assert.equal(resolved.modelId, "local-model");
    const runtime = createOpenAiCompatibleDependencies(
      resolved.modelId,
      resolved.baseUrl,
      () => resolved.apiKey,
    );
    assert.equal(runtime.model.id, "local-model");
    assert.equal(runtime.model.baseUrl, "https://llm.local/v1");
  } finally {
    setAiProviderOverride(undefined);
  }
});

test("OpenAI-compatible runtime caps maxTokens for BYO hosts", () => {
  assert.equal(resolveOpenAiCompatMaxTokens(384_000), OPENAI_COMPAT_MAX_TOKENS_CEILING);
  assert.equal(resolveOpenAiCompatMaxTokens(384_000, { LLM_MAX_TOKENS: "8192" }), 8192);
  const runtime = createOpenAiCompatibleDependencies("agnes-2.5-flash", "https://example.invalid/v1", () => "k");
  assert.ok(runtime.model.maxTokens <= OPENAI_COMPAT_MAX_TOKENS_CEILING);
  assert.equal(runtime.model.id, "agnes-2.5-flash");
});

test("model names DeepSeek switched off are replaced where the app or .env.example had filled them in", () => {
  const model = (baseUrl: string, modelId: string) => normalizeAiProviderConfig({ baseUrl, modelId }).modelId;
  assert.equal(model("https://api.deepseek.com", "deepseek-chat"), "deepseek-flash");
  assert.equal(model("https://api.deepseek.com/v1", "deepseek-reasoner"), "deepseek-flash");
  assert.equal(model("https://api.deepseek.com", "deepseek-v4-pro"), "deepseek-v4-pro");
  assert.equal(model("https://relay.example/v1", "deepseek-chat"), "deepseek-chat", "a relay may still map it");
  assert.equal(model("", ""), "deepseek-flash");
});

test("a context window comes from the form or LLM_CONTEXT_WINDOW and replaces the catalogue's", () => {
  assert.equal(readAiProviderFromEnv({ LLM_CONTEXT_WINDOW: "32768" }).contextWindow, 32_768);
  for (const value of ["", "lots", "128", "-1", "1.5"]) {
    assert.equal("contextWindow" in readAiProviderFromEnv({ LLM_CONTEXT_WINDOW: value }), false, value);
  }
  const window = (contextWindow?: number) => {
    const { model } = createOpenAiCompatibleDependencies("local", "http://localhost:11434/v1", () => "", contextWindow);
    return [model.contextWindow, model.maxTokens];
  };
  assert.deepEqual(window(), [128_000, 16_384]);
  assert.deepEqual(window(32_768), [32_768, 8_192], "the reply stays well inside a smaller window");
});
