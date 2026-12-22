import assert from "node:assert/strict";
import test from "node:test";

import { resolveAiProviderConfig, setAiProviderOverride } from "../src/ai-provider-runtime.js";
import { createOpenAiCompatibleDependencies } from "../src/agent/openai-compatible-runtime.js";

// Many developers have OPENAI_API_KEY set system-wide. It was sent to the default address,
// api.deepseek.com. A vendor's key may only reach that vendor's address.
const DEEPSEEK = "https://api.deepseek.com";
const OPENAI = "https://api.openai.com/v1";
const env = (values: NodeJS.ProcessEnv) => {
  setAiProviderOverride(undefined);
  return resolveAiProviderConfig(values);
};

test("OPENAI_API_KEY alone means OpenAI, with a model OpenAI has", () => {
  assert.deepEqual(env({ OPENAI_API_KEY: "openai" }),
    { baseUrl: OPENAI, apiKey: "openai", modelId: "gpt-5.6-luna" });
  assert.equal(createOpenAiCompatibleDependencies("gpt-5.6-luna", OPENAI).model.provider, "openai",
    "the model is listed in pi-ai's catalogue");
  assert.equal(env({ OPENAI_API_KEY: "openai", LLM_MODEL: "gpt-5.4-mini" }).modelId, "gpt-5.4-mini");
});

test("DEEPSEEK_API_KEY alone means DeepSeek with the default model", () => {
  assert.deepEqual(env({ DEEPSEEK_API_KEY: "deepseek" }),
    { baseUrl: DEEPSEEK, apiKey: "deepseek", modelId: "deepseek-flash" });
});

test("with both vendor keys the default address gets its own key", () => {
  assert.deepEqual(env({ OPENAI_API_KEY: "openai", DEEPSEEK_API_KEY: "deepseek" }),
    { baseUrl: DEEPSEEK, apiKey: "deepseek", modelId: "deepseek-flash" });
});

test(".env.example copied with an empty LLM_API_KEY does not pick up another vendor's key", () => {
  const copied = { LLM_BASE_URL: DEEPSEEK, LLM_API_KEY: "", LLM_MODEL: "deepseek-flash" };
  assert.equal(env({ ...copied, OPENAI_API_KEY: "openai" }).apiKey, "");
  assert.equal(env({ ...copied, OPENAI_API_KEY: "openai", DEEPSEEK_API_KEY: "deepseek" }).apiKey, "deepseek");
});

test("a vendor key follows only an address of that vendor", () => {
  assert.equal(env({ LLM_BASE_URL: "https://api.openai.com/v1/", OPENAI_API_KEY: "openai" }).apiKey, "openai");
  assert.equal(env({ LLM_BASE_URL: "https://other.example/v1", OPENAI_API_KEY: "openai" }).apiKey, "");
  assert.equal(env({ OPENAI_BASE_URL: "https://relay.example/v1", DEEPSEEK_API_KEY: "deepseek" }).apiKey, "");
  assert.equal(env({ OPENAI_BASE_URL: DEEPSEEK, DEEPSEEK_API_KEY: "deepseek" }).apiKey, "deepseek");
  assert.equal(env({ OPENAI_BASE_URL: "http://api.deepseek.com", DEEPSEEK_API_KEY: "deepseek" }).apiKey, "",
    "not over an unencrypted connection");
});

test("OPENAI_BASE_URL names where OPENAI_API_KEY belongs", () => {
  const relay = { OPENAI_BASE_URL: "https://relay.example/v1", OPENAI_API_KEY: "relay" };
  assert.deepEqual(env({ ...relay, COOLTO_MODEL: "m" }),
    { baseUrl: "https://relay.example/v1", apiKey: "relay", modelId: "m" });
  assert.equal(env({ ...relay, LLM_BASE_URL: OPENAI }).apiKey, "");
});

test("the neutral LLM_* variables keep working as documented", () => {
  assert.deepEqual(env({ LLM_BASE_URL: "https://llm.example/v1", LLM_API_KEY: "key", LLM_MODEL: "m" }),
    { baseUrl: "https://llm.example/v1", apiKey: "key", modelId: "m" });
  assert.deepEqual(env({ LLM_API_KEY: "key", OPENAI_API_KEY: "openai" }),
    { baseUrl: DEEPSEEK, apiKey: "key", modelId: "deepseek-flash" });
  assert.deepEqual(env({ LLM_BASE_URL: "http://localhost:11434/v1", LLM_MODEL: "qwen3" }),
    { baseUrl: "http://localhost:11434/v1", apiKey: "", modelId: "qwen3" });
  assert.deepEqual(env({}), { baseUrl: DEEPSEEK, apiKey: "", modelId: "deepseek-flash" });
});
