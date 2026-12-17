import assert from "node:assert/strict";
import test from "node:test";

import { DEFAULT_LLM_BASE_URL } from "../src/ai-provider-config.js";
import { resolveAiProviderConfig, setAiProviderOverride } from "../src/ai-provider-runtime.js";

function withOverride<T>(config: Parameters<typeof setAiProviderOverride>[0], run: () => T): T {
  setAiProviderOverride(config);
  try {
    return run();
  } finally {
    setAiProviderOverride(undefined);
  }
}

test("an environment key is never sent to a saved custom address that has no key", () => {
  const resolved = withOverride({ baseUrl: "https://llm.example.com/v1", modelId: "m" }, () =>
    resolveAiProviderConfig({ DEEPSEEK_API_KEY: "env-deepseek", OPENAI_API_KEY: "env-openai" }));
  assert.equal(resolved.baseUrl, "https://llm.example.com/v1");
  assert.equal(resolved.apiKey, "");
});

test("an environment key still serves the default address", () => {
  const resolved = withOverride(undefined, () => resolveAiProviderConfig({ DEEPSEEK_API_KEY: "env-deepseek" }));
  assert.equal(resolved.baseUrl, DEFAULT_LLM_BASE_URL);
  assert.equal(resolved.apiKey, "env-deepseek");
});

test("an environment key serves the address the environment names, trailing slash or not", () => {
  const env = { LLM_BASE_URL: "https://llm.example.com/v1/", LLM_API_KEY: "env-key" };
  const fromEnv = withOverride(undefined, () => resolveAiProviderConfig(env));
  assert.equal(fromEnv.apiKey, "env-key");
  const saved = withOverride({ baseUrl: "https://llm.example.com/v1" }, () => resolveAiProviderConfig(env));
  assert.equal(saved.apiKey, "env-key");
});

test("a saved key always wins and stays with its saved address", () => {
  const resolved = withOverride({ baseUrl: "https://llm.example.com/v1", apiKey: "saved" }, () =>
    resolveAiProviderConfig({ DEEPSEEK_API_KEY: "env-deepseek" }));
  assert.equal(resolved.apiKey, "saved");
});
