import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test from "node:test";

import { PROVIDER_ERRORS } from "../src/agent/provider-error-message.js";
import type { AiProviderDesktopApi, AiProviderSaveInput, AiProviderTestResult } from "../src/desktop/shared/types/ai-provider.js";

// Renderer modules use bundler resolution; non-literal specifiers keep them out of the Node tsc program.
const settings = "../src/desktop/renderer/src/settings/";
const { guessProviders, tidyKey } = await import(`${settings}provider-key.js`);
const { orderedModels, suggestedModels } = await import(`${settings}model-choice.js`);
const { connectProvider, isConnected } = await import(`${settings}connect-provider.js`);
const { connectingMessage } = await import(`${settings}ai-provider-messages.js`);
const { AI_PROVIDER_PRESETS, serviceOptions } = await import(`${settings}ai-provider-presets.js`);

/** Made up here: no real key belongs in a repository. */
const letters = (length: number) => randomBytes(length).toString("hex").replace(/\d/gu, "Z").slice(0, length);
const hex = (length: number) => randomBytes(length).toString("hex").slice(0, length);

test("a key that only one service hands out selects that service", () => {
  for (const [key, service] of [
    [`sk-or-v1-${hex(64)}`, "openrouter"], [`sk-ant-api03-${letters(90)}`, "anthropic"],
    [`sk-proj-${letters(60)}`, "openai"], [`sk-svcacct-${letters(60)}`, "openai"], [`AIza${letters(35)}`, "gemini"],
    [`bce-v3/ALTAK-${letters(20)}/${hex(40)}`, "qianfan"], [`${hex(32)}.${letters(16)}`, "zhipu"], [randomUUID(), "volcengine"],
  ] as const) assert.deepEqual(guessProviders(key), [service], key.slice(0, 8));
});

test("a key that several services hand out leaves the choice to the user", () => {
  assert.deepEqual(guessProviders(`sk-${hex(32)}`), ["deepseek", "dashscope", "dashscope-intl"]);
  assert.ok(guessProviders(`sk-${letters(48)}`).includes("moonshot"));
  assert.deepEqual(guessProviders(`sk-api-${letters(60)}`), ["minimax", "minimax-intl"]);
  assert.deepEqual(guessProviders("something else entirely"), []);
  const known = new Set(AI_PROVIDER_PRESETS.map(({ id }: { id: string }) => id));
  for (const key of [`sk-${hex(32)}`, `sk-${letters(48)}`, `sk-ws-${letters(20)}`, `sk-${letters(20)}`]) {
    for (const id of guessProviders(key)) assert.ok(known.has(id), id);
  }
});

test("what is copied along with a key is dropped", () => {
  for (const text of ["  sk-abc\n", "\"sk-abc\",", "Bearer sk-abc", "Authorization: Bearer sk-abc", "DEEPSEEK_API_KEY=sk-abc",
    "export OPENAI_API_KEY='sk-abc'", "sk-\u200babc", "“sk-abc”"]) assert.equal(tidyKey(text), "sk-abc", text);
});

test("the suggested model is the newest of its kind among the ones the service lists", () => {
  assert.deepEqual(suggestedModels("https://api.deepseek.com", ["deepseek-pro", "deepseek-flash"]), ["deepseek-flash"]);
  assert.equal(suggestedModels("https://dashscope.aliyuncs.com/compatible-mode/v1",
    ["qwen3.6-plus", "qwen3.10-plus", "qwen3.9-plus", "qwen3.7-max"])[0], "qwen3.10-plus");
  assert.equal(suggestedModels("https://dashscope-intl.aliyuncs.com/compatible-mode/v1", ["qwen3-max", "qwen3.7-plus"])[0], "qwen3.7-plus");
  assert.equal(suggestedModels("https://openrouter.ai/api/v1", ["openai/gpt-6-luna", "deepseek/deepseek-v4.1-flash"])[0],
    "deepseek/deepseek-v4.1-flash");
  assert.deepEqual(suggestedModels("https://api.openai.com/v1", ["something-new"]), [], "no name is made up");
  assert.deepEqual(orderedModels("https://api.deepseek.com", ["b-1", "a-1", "a-2", "deepseek-flash"]),
    ["deepseek-flash", "a-2", "a-1", "b-1"]);
});

const DEEPSEEK = "https://api.deepseek.com";
function service(over: Partial<AiProviderDesktopApi> & { answers?: Record<string, AiProviderTestResult> } = {}) {
  const calls: string[] = [];
  const { answers = {}, ...rest } = over;
  const api = {
    models: async (input: { baseUrl: string }) => ({ status: "ok", baseUrl: input.baseUrl, models: ["deepseek-flash", "deepseek-pro"] }),
    test: async (input: AiProviderSaveInput) => {
      calls.push(`test ${input.modelId}`);
      return answers[input.modelId] ?? { status: "ok", message: "" };
    },
    save: async (input: AiProviderSaveInput) => {
      calls.push(`save ${input.baseUrl} ${input.modelId}`);
      return { baseUrl: input.baseUrl, modelId: input.modelId, hasApiKey: true };
    },
    ...rest,
  } as unknown as AiProviderDesktopApi;
  return { api, calls, connect: (input: Partial<AiProviderSaveInput> = {}) =>
    connectProvider(api, { baseUrl: DEEPSEEK, modelId: "", apiKey: "sk-x", ...input }) };
}

test("connecting finds a model, tries it and saves it", async () => {
  const { calls, connect } = service();
  assert.equal((await connect()).status, "connected");
  assert.deepEqual(calls, ["test deepseek-flash", `save ${DEEPSEEK} deepseek-flash`]);
});

test("nothing is saved when the service refuses the key, and no second model is tried", async () => {
  const refused = service({ models: async () => ({ status: "refused", message: PROVIDER_ERRORS.keyRejected }) });
  assert.deepEqual([(await refused.connect()).status, refused.calls], ["failed", []]);
  const empty = service({ answers: { "deepseek-flash": { status: "failed", message: PROVIDER_ERRORS.quota } } });
  const outcome = await empty.connect();
  assert.deepEqual([outcome.status, outcome.message, outcome.modelId], ["failed", PROVIDER_ERRORS.quota, "deepseek-flash"]);
  assert.deepEqual(empty.calls, ["test deepseek-flash"]);
});

test("a listed model that this key may not use gives way to the next suggestion", async () => {
  const models = async (input: { baseUrl: string }) => ({ status: "ok" as const, baseUrl: input.baseUrl, models: ["kimi-k3", "kimi-latest"] });
  const { calls, connect } = service({ models, answers: {
    "kimi-k3": { status: "failed", message: PROVIDER_ERRORS.modelNotFound, otherModelMayWork: true } } });
  assert.equal((await connect({ baseUrl: "https://api.moonshot.cn/v1" })).status, "connected");
  assert.deepEqual(calls, ["test kimi-k3", "test kimi-latest", "save https://api.moonshot.cn/v1 kimi-latest"]);
  const chosen = service({ models, answers: {
    "kimi-k3": { status: "failed", message: PROVIDER_ERRORS.modelNotFound, otherModelMayWork: true } } });
  assert.equal((await chosen.connect({ modelId: "kimi-k3" })).status, "failed", "the user's own choice is not replaced");
});

test("a model that answers without calling tools is used only when nothing better does, with its warning", async () => {
  const limited: AiProviderTestResult = { status: "limited", message: "没有调用工具" };
  const local = "http://localhost:11434/v1";
  const models = async () => ({ status: "ok" as const, baseUrl: local, models: ["a:1b", "b:7b"] });
  const one = service({ models, answers: { "a:1b": limited } });
  assert.equal((await one.connect({ baseUrl: local })).warning, undefined);
  assert.equal(one.calls.at(-1), `save ${local} b:7b`);
  const both = service({ models, answers: { "a:1b": limited, "b:7b": limited } });
  assert.equal((await both.connect({ baseUrl: local })).warning, limited.message);
});

test("without a list the user names the model, and the address found for the list is kept", async () => {
  const none = service({ models: async () => ({ status: "unavailable", message: "没有列表" }) });
  assert.equal((await none.connect({ baseUrl: "https://relay.example/v1" })).status, "needs_model");
  assert.deepEqual(none.calls, []);
  assert.equal((await none.connect({ baseUrl: "https://relay.example/v1", modelId: "m" })).status, "connected");
  const versioned = service({ models: async () => ({ status: "ok", baseUrl: "https://relay.example/v1", models: ["m"] }) });
  await versioned.connect({ baseUrl: "https://relay.example" });
  assert.equal(versioned.calls.at(-1), "save https://relay.example/v1 m");
});

test("being connected takes a key, or a server of one's own", () => {
  assert.equal(isConnected({ baseUrl: DEEPSEEK, hasApiKey: false }), false);
  assert.equal(isConnected({ baseUrl: DEEPSEEK, hasApiKey: true }), true);
  assert.equal(isConnected({ baseUrl: "http://localhost:11434/v1", hasApiKey: false }), true);
  assert.equal(isConnected({ baseUrl: "http://192.168.1.20:11434/v1", hasApiKey: false }), true);
});

test("on the page that connects a model no reason sends the user to that same page", () => {
  for (const name of ["keyRequired", "keyRejected", "quota", "modelNotFound", "addressNotFound", "toolsUnsupported", "badRequest",
    "localUnreachable", "unreachable"] as const) {
    assert.doesNotMatch(connectingMessage(PROVIDER_ERRORS[name]), /「设置/u, name);
  }
  assert.equal(connectingMessage(`${PROVIDER_ERRORS.badRequest}\nservice said: no`).split("\n")[1], "service said: no");
});

test("every service can be found in the list, the recommended one first", () => {
  assert.equal(serviceOptions()[0].id, "deepseek");
  assert.equal(serviceOptions().length, AI_PROVIDER_PRESETS.length);
  for (const { id, group, keyPage } of AI_PROVIDER_PRESETS) {
    assert.equal(Boolean(keyPage), group !== "local", id);
    if (keyPage) assert.match(keyPage, /^https:\/\//u);
  }
});
