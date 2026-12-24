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
const settingsModule = "../src/desktop/renderer/src/settings/open-settings.js";
registerSfc(["AiProviderSettings", "ConnectAnswer", "ModelPicker", "ProviderKeyField", "SavedProviders"]);

const DEEPSEEK = { baseUrl: "https://api.deepseek.com", modelId: "deepseek-flash", hasApiKey: true };
async function form(over: Record<string, unknown> = {}, shell: Record<string, unknown> = {}, events: Record<string, unknown> = {}) {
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
    models: async (input: Record<string, unknown>) => {
      sent.push(["models", input]);
      return { status: "ok", baseUrl: input.baseUrl, models: ["kimi-k3", "kimi-k2", "deepseek-flash"] };
    },
    ...over,
  }, shell };
  const { root } = mountSfc(await loadComponent("AiProviderSettings"), { api, ...events });
  await settle();
  const input = (name: string) => root.byTag("input").find((node) => node.props.name === name)!;
  const type = async (name: string, value: string) => {
    (input(name).props["onUpdate:modelValue"] as (value: string) => void)(value);
    await settle();
  };
  const button = (text: string) => root.byTag("button").find((node) => node.text.trim() === text)!;
  const press = async (text: string) => { button(text).props.onClick(); await settle(); };
  const choose = async (id: string) => { stub("DialogSelect")["onUpdate:modelValue"](id); await settle(); };
  const connect = async () => { root.byTag("form")[0]!.props.onSubmit({ preventDefault() {} }); await settle(); await settle(); };
  const sentAs = (name: string) => sent.filter(([call]) => call === name).map(([, input]) => input);
  return { root, sent, sentAs, type, press, choose, button, connect };
}

test("choosing a service fills in its address and leaves the key to the user", async () => {
  const { sent, sentAs, root, choose, type, connect } = await form();
  assert.equal(stub("DialogSelect").modelValue, "deepseek");
  await connect();
  assert.deepEqual(sentAs("save"), [{ baseUrl: DEEPSEEK.baseUrl, modelId: DEEPSEEK.modelId }], "the saved key stays where it is");
  sent.length = 0;
  await choose("moonshot");
  await type("llm-api-key", "sk-kimi");
  await connect();
  const KIMI = "https://api.moonshot.cn/v1";
  assert.deepEqual(sent, [["models", { baseUrl: KIMI, apiKey: "sk-kimi" }],
    ["test", { baseUrl: KIMI, modelId: "kimi-k3", apiKey: "sk-kimi" }], ["save", { baseUrl: KIMI, modelId: "kimi-k3", apiKey: "sk-kimi" }]],
    "the newest model of the service was found, tried and saved");
  assert.match(root.text, /已连接 Kimi（月之暗面） · kimi-k3/u);
});

test("a model the user names is the one that is used", async () => {
  const { sentAs, choose, type, connect } = await form();
  await choose("moonshot");
  await type("llm-model", " kimi-k2 ");
  await type("llm-api-key", "sk-kimi");
  await connect();
  assert.deepEqual(sentAs("test").map(({ modelId }) => modelId), ["kimi-k2"]);
});

// Someone without a key was told to have one ready, and nowhere what it is or where it comes from.
test("the form says what an API key is and opens the provider's page for it", async () => {
  const opened: string[] = [];
  const { root, choose, press } = await form({}, { openExternal: async (url: string) => { opened.push(url); } });
  assert.match(root.text, /API Key 是模型服务商发给你的一串密码/u);
  await press("去服务商网站创建");
  await choose("moonshot");
  await press("去服务商网站创建");
  assert.deepEqual(opened, ["https://platform.deepseek.com/api_keys", "https://platform.kimi.com/console/api-keys"]);
  await choose("ollama");
  assert.doesNotMatch(root.text, /API Key 是模型服务商|去服务商网站创建/u, "a model on this computer needs no key");
});

// "Other" was greyed out, as if an address of one's own were not possible.
test("another service can be chosen from the list and leaves the address to the user", async () => {
  const { root, sent, sentAs, choose, type, connect } = await form();
  await choose("custom");
  assert.equal(stub("DialogSelect").modelValue, "custom");
  await type("llm-base-url", "relay.example/v1/chat/completions");
  await type("llm-model", "some-model");
  await connect();
  assert.match(root.text, /请粘贴 API Key/u);
  await type("llm-api-key", "sk-relay");
  await connect();
  assert.deepEqual(sentAs("save"), [{ baseUrl: "https://relay.example/v1", modelId: "some-model", apiKey: "sk-relay" }]);
  sent.length = 0;
  await choose("deepseek");
  await choose("custom");
  await connect();
  assert.match(root.text, /请填写接口地址/u, "the address of the previous service does not stay");
  assert.deepEqual(sent, []);
});

test("a test result disappears as soon as the form changes", async () => {
  const { root, connect, type } = await form();
  await connect();
  assert.match(root.text, /已连接/u);
  await type("llm-model", "another");
  assert.doesNotMatch(root.text, /已连接 /u);
});

test("a result that arrives after a change is not shown for the new values", async () => {
  let answer: (value: unknown) => void = () => undefined;
  const { root, connect, type, button } = await form({ test: () => new Promise((resolve) => { answer = resolve; }) });
  await connect();
  assert.equal(button("正在连接…").props.disabled, true);
  assert.match(root.text, /正在测试 deepseek-flash…/u);
  await type("llm-model", "another");
  answer({ status: "ok", message: "连接成功，模型可以使用。" });
  await settle();
  assert.doesNotMatch(root.text, /已连接 /u);
});

test("a context length is sent in tokens, and a small one is pointed out", async () => {
  const { root, sentAs, connect, type } = await form();
  await type("llm-context-window", "32k");
  assert.equal(root.byClass("attention").length, 1);
  await connect();
  assert.equal(sentAs("test")[0]!.contextWindow, 32_000);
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
    const { root, sent, choose, type, connect } = await form({ get });
    await choose("custom");
    await type("llm-api-key", "sk-of-another-service");
    await connect();
    assert.match(root.text, /请填写接口地址/u);
    assert.deepEqual(sent, []);
    await type("llm-base-url", "https://relay.example/v1");
    assert.doesNotMatch(root.text, /请填写接口地址/u);
  }
});

test("what the service refuses is said in words for this page, and the values stay", async () => {
  const { root, sentAs, connect, type, press, choose } = await form({ models: async () => (
    { status: "refused", message: "模型服务不接受这个 API Key。请在「设置 → AI 接口」检查 Key 是否填写正确、是否属于这个接口地址。" }) });
  await choose("moonshot");
  await type("llm-api-key", "sk-wrong");
  await connect();
  assert.match(root.text, /这个 Key 没有通过/u);
  assert.doesNotMatch(root.text, /「设置|已连接 /u);
  assert.equal(root.byTag("input").find((node) => node.props.name === "llm-api-key")!.props.readonly, false);
  assert.deepEqual(sentAs("save"), []);
  await press("仍然保存");
  assert.match(root.text, /请填写模型名/u, "there is no list to choose from, and no name is made up");
  await type("llm-model", "kimi-k3");
  await connect();
  await press("仍然保存");
  assert.deepEqual(sentAs("save"), [{ baseUrl: "https://api.moonshot.cn/v1", modelId: "kimi-k3", apiKey: "sk-wrong" }]);
  assert.match(root.text, /已保存 Kimi（月之暗面）.*还没有测试通过/u, "it is not called connected");
});

test("a saved service is used again, or removed after a second press", async () => {
  const calls: string[] = [];
  const KIMI = { baseUrl: "https://api.moonshot.cn/v1", modelId: "kimi-k3", hasApiKey: true };
  const both = { ...DEEPSEEK, others: [KIMI] };
  const { root, press } = await form({ get: async () => both,
    use: async (address: string) => { calls.push(`use ${address}`); return { ...KIMI, others: [DEEPSEEK] }; },
    forget: async (address: string) => { calls.push(`forget ${address}`); return KIMI; } });
  await press("切换到它");
  assert.equal(stub("DialogSelect").modelValue, "moonshot");
  assert.match(root.text, /已切换到 Kimi（月之暗面） · kimi-k3/u);
  const remove = () => root.byTag("button").filter((node) => /移除/u.test(node.text)).at(-1)!;
  remove().props.onClick();
  await settle();
  assert.equal(remove().text.trim(), "确认移除");
  assert.equal(calls.length, 1, "the first press only asks");
  remove().props.onClick();
  await settle();
  assert.deepEqual(calls, [`use ${KIMI.baseUrl}`, `forget ${DEEPSEEK.baseUrl}`]);
  assert.doesNotMatch(root.text, /DeepSeek.*移除/u);
});

test("whoever came to get past an error goes on by itself; whoever came from the menu stays", async () => {
  const { connectModel } = await import(settingsModule) as { connectModel(next: () => void): void };
  let [done, went] = [0, 0];
  const { connect } = await form({}, {}, { onDone: () => { done += 1; } });
  await connect();
  assert.deepEqual([done, went], [0, 0]);
  connectModel(() => { went += 1; });
  await connect();
  assert.deepEqual([done, went], [1, 1]);
  await connect();
  assert.deepEqual([done, went], [1, 1], "only once");
});

test("a pasted key selects its service; one that several could have made is not sent to the one shown", async () => {
  const NOT_YET = { ...DEEPSEEK, hasApiKey: false };
  const { root, sent, sentAs, type, connect, press } = await form({ get: async () => NOT_YET });
  assert.equal(root.byTag("input").find((node) => node.props.name === "llm-model")!.props.modelValue ?? "", "");
  const key = `sk-${"0a1b".repeat(8)}`;
  await type("llm-api-key", key);
  assert.equal(stub("DialogSelect").modelValue, "", "DeepSeek was only the default");
  await connect();
  assert.match(root.text, /请先选这个 Key 是哪家的/u);
  assert.equal(sent.length, 0);
  await press("通义千问（阿里百炼）");
  await connect();
  assert.deepEqual(sentAs("save").map(({ baseUrl, apiKey }) => [baseUrl, apiKey]),
    [["https://dashscope.aliyuncs.com/compatible-mode/v1", key]]);

  const replaced = await form();
  await replaced.type("llm-api-key", key);
  assert.equal(stub("DialogSelect").modelValue, "deepseek", "a new key for the service in use needs no question");
});

test("an address of another server does not keep the model of the one before", async () => {
  const { sentAs, type, connect } = await form();
  await type("llm-base-url", "http://localhost:11434/v1");
  await connect();
  assert.deepEqual(sentAs("test").map(({ modelId }) => modelId), ["deepseek-flash"], "it came from the list of that server");
  assert.equal(sentAs("models").length, 1);
});
