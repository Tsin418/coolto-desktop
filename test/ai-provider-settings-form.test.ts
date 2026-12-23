import assert from "node:assert/strict";
import test from "node:test";

import { loadComponent, mountSfc, registerSfc, settle, stub } from "./support/tracker-sfc.js";

const presetsModule = "../src/desktop/renderer/src/settings/ai-provider-presets.js";
const { AI_PROVIDER_PRESETS, parseContextWindow, presetFor, sendsKeyInTheOpen } = await import(presetsModule) as {
  AI_PROVIDER_PRESETS: Array<{ id: string; baseUrl: string }>;
  parseContextWindow(text: string): number | undefined;
  presetFor(baseUrl: string): string;
  sendsKeyInTheOpen(baseUrl: string): boolean;
};
registerSfc(["AiProviderSettings"]);

const DEEPSEEK = { baseUrl: "https://api.deepseek.com", modelId: "deepseek-flash", hasApiKey: true };
async function form(over: Record<string, unknown> = {}, shell: Record<string, unknown> = {}) {
  const sent: Array<[string, Record<string, unknown>]> = [];
  const api = { aiProvider: {
    get: async () => DEEPSEEK,
    save: async (input: Record<string, unknown>) => {
      sent.push(["save", input]);
      return { baseUrl: input.baseUrl, modelId: input.modelId, hasApiKey: true };
    },
    test: async (input: Record<string, unknown>) => {
      sent.push(["test", input]);
      return { status: "ok", message: "连接成功，模型可以使用。" };
    },
    ...over,
  }, shell };
  const { root } = mountSfc(await loadComponent("AiProviderSettings"), { api });
  await settle();
  const input = (name: string) => root.byTag("input").find((node) => node.props.name === name)!;
  const type = async (name: string, value: string) => {
    (input(name).props["onUpdate:modelValue"] as (value: string) => void)(value);
    await settle();
  };
  const button = (text: string) => root.byTag("button").find((node) => node.text.trim() === text)!;
  const press = async (text: string) => { button(text).props.onClick(); await settle(); };
  const choose = async (id: string) => { stub("DialogSelect")["onUpdate:modelValue"](id); await settle(); };
  return { root, sent, type, press, choose, button };
}

test("choosing a service fills in its address and leaves model and key to the user", async () => {
  const { sent, choose, type, press } = await form();
  assert.equal(stub("DialogSelect").modelValue, "deepseek");
  await choose("moonshot");
  await type("llm-model", "kimi-k2");
  await type("llm-api-key", "sk-kimi");
  await press("测试连接");
  assert.deepEqual(sent, [["test", { baseUrl: "https://api.moonshot.cn/v1", modelId: "kimi-k2", apiKey: "sk-kimi" }]]);
  await choose("deepseek");
  await press("测试连接");
  assert.deepEqual(sent[1], ["test", { baseUrl: DEEPSEEK.baseUrl, modelId: DEEPSEEK.modelId }],
    "back at the saved service the saved model returns and its key is used");
});

// Someone without a key was told to have one ready, and nowhere what it is or where it comes from.
test("the form says what an API key is and opens the provider's page for it", async () => {
  const opened: string[] = [];
  const { root, choose, press } = await form({}, { openExternal: async (url: string) => { opened.push(url); } });
  assert.match(root.text, /API Key 是模型服务商发给你的一串密码/u);
  await press("去服务商网站创建");
  await choose("moonshot");
  await press("去服务商网站创建");
  assert.deepEqual(opened, ["https://platform.deepseek.com/api_keys", "https://platform.moonshot.cn/console/api-keys"]);
  await choose("ollama");
  assert.doesNotMatch(root.text, /API Key 是模型服务商|去服务商网站创建/u, "a model on this computer needs no key");
});

// "Other" was greyed out, as if an address of one's own were not possible.
test("another service can be chosen from the list and leaves the address to the user", async () => {
  const { root, sent, choose, type, press } = await form();
  await choose("custom");
  assert.equal(stub("DialogSelect").modelValue, "custom");
  await type("llm-base-url", "https://relay.example/v1");
  await type("llm-model", "some-model");
  await press("测试连接");
  assert.deepEqual(sent, [["test", { baseUrl: "https://relay.example/v1", modelId: "some-model" }]]);
  await choose("deepseek");
  await choose("custom");
  await press("测试连接");
  assert.match(root.text, /请填写接口地址/u, "the address of the previous service does not stay");
  assert.equal(sent.length, 1);
});

test("a test result disappears as soon as the form changes", async () => {
  const { root, press, type } = await form();
  await press("测试连接");
  assert.match(root.text, /连接成功/u);
  await type("llm-model", "another");
  assert.doesNotMatch(root.text, /连接成功/u);
});

test("a result that arrives after a change is not shown for the new values", async () => {
  let answer: (value: unknown) => void = () => undefined;
  const { root, press, type, button } = await form({ test: () => new Promise((resolve) => { answer = resolve; }) });
  await press("测试连接");
  assert.equal(button("正在测试…").props.disabled, true);
  await type("llm-model", "another");
  answer({ status: "ok", message: "连接成功，模型可以使用。" });
  await settle();
  assert.doesNotMatch(root.text, /连接成功/u);
});

test("a context length is sent in tokens, and a small one is pointed out", async () => {
  const { root, sent, press, type } = await form();
  await type("llm-context-window", "32k");
  assert.equal(root.byClass("attention").length, 1);
  await press("测试连接");
  assert.equal(sent[0]![1].contextWindow, 32_000);
  await type("llm-context-window", "1M");
  assert.equal(root.byClass("attention").length, 0);
  for (const [text, tokens] of [["", undefined], ["131,072", 131_072], ["128K", 128_000], ["0.5m", 500_000]] as const) {
    assert.equal(parseContextWindow(text), tokens, text);
  }
  assert.ok(Number.isNaN(parseContextWindow("很长")));
});

test("the form warns before a key crosses the internet unencrypted", async () => {
  const { root, type } = await form();
  await type("llm-base-url", "http://llm.example.com/v1");
  assert.match(root.text, /没有加密/u);
  for (const address of ["http://203.0.113.9:8000/v1", "http://172.32.0.1/v1", "http://[2001:4860::1]/v1", " HTTP://api.example.com"]) {
    assert.equal(sendsKeyInTheOpen(address), true, address);
  }
  for (const address of ["https://llm.example.com/v1", "http://localhost:11434/v1", "http://127.0.0.1:1234", "http://[::1]:80/v1",
    "http://192.168.1.20:1234/v1", "http://10.0.0.5/v1", "http://172.20.0.2/v1", "http://100.100.1.1/v1", "http://[fd00::5]/v1",
    "http://nas:8080/v1", "http://gpu.local/v1", "http://", "not an address"]) {
    assert.equal(sendsKeyInTheOpen(address), false, address);
  }
});

test("every ready choice is recognised again, over https or on this computer", () => {
  for (const { id, baseUrl } of AI_PROVIDER_PRESETS) {
    assert.equal(presetFor(`${baseUrl}/`), id);
    assert.match(baseUrl, /^https:\/\/|^http:\/\/localhost:/u);
  }
  assert.equal(presetFor("https://relay.example/v1"), "custom");
});

// An empty address meant DeepSeek: the key of another service was tested against, and saved for, DeepSeek.
test("a key is never sent or saved without an address", async () => {
  const unreadable = async () => { throw new Error("Error invoking remote method 'ai-provider:get': Error: unreadable"); };
  for (const get of [async () => DEEPSEEK, unreadable]) {
    const { root, sent, choose, type, press } = await form({ get });
    await choose("custom");
    await type("llm-api-key", "sk-of-another-service");
    for (const action of ["测试连接", "保存 AI 接口"]) {
      if (action === "测试连接") await press(action);
      else { root.byTag("form")[0]!.props.onSubmit({ preventDefault() {} }); await settle(); }
      assert.match(root.text, /请填写接口地址/u, action);
    }
    assert.deepEqual(sent, []);
    await type("llm-base-url", "https://relay.example/v1");
    assert.doesNotMatch(root.text, /请填写接口地址/u);
  }
});
