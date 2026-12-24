import assert from "node:assert/strict";
import test from "node:test";

import { PROVIDER_ERRORS } from "../src/agent/provider-error-message.js";
import { loadComponent, mountSfc, registerSfc, settle, stub, stubs } from "./support/tracker-sfc.js";

// What a person does with the form that connects a model, in an order nobody planned.
registerSfc(["AiProviderSettings", "FirstRunSetup", "ConnectAnswer", "ModelPicker", "ProviderKeyField", "SavedProviders"]);
const renderer = "../src/desktop/renderer/src/";
const settings = await loadComponent("AiProviderSettings");
const firstPage = (await import(`${renderer}onboarding/FirstRunSetup.vue`)).default;
const { connectModel, onSettingsClosed, settingsClosed } = await import(`${renderer}settings/open-settings.js`);
const { tidyKey } = await import(`${renderer}settings/provider-key.js`);

const DEEPSEEK = { baseUrl: "https://api.deepseek.com", modelId: "deepseek-flash", hasApiKey: true };
const RELAY = { baseUrl: "https://relay.example/v1", modelId: "relay-model", hasApiKey: true };
const OLLAMA = { baseUrl: "http://localhost:11434/v1", modelId: "qwen3:8b", hasApiKey: false };
const NOTHING = { ...DEEPSEEK, hasApiKey: false };
/** The shape DeepSeek and Aliyun share. */
const SHARED_KEY = `sk-${"0a1b".repeat(8)}`;

async function open(page: unknown, inUse: object, over: Record<string, unknown> = {}, events: Record<string, unknown> = {}) {
  const calls: Array<[string, any]> = [];
  const note = (name: string, answer: (input: any) => unknown) => async (input: any) => { calls.push([name, input]); return answer(input); };
  const api = { shell: {}, aiProvider: {
    get: async () => inUse,
    models: note("models", (input) => ({ status: "ok", baseUrl: input.baseUrl, models: ["deepseek-flash", "kimi-k3"] })),
    test: note("test", () => ({ status: "ok", message: "" })),
    save: note("save", (input) => ({ baseUrl: input.baseUrl, modelId: input.modelId, hasApiKey: true })), ...over } };
  const { root, unmount } = mountSfc(page, { api, busy: false, ...events });
  await settle();
  const field = (name: string) => root.byTag("input").find((node) => node.props.name === name);
  const button = (text: string) => root.byTag("button").find((node) => node.text.trim() === text);
  return { root, unmount, calls, field, button,
    type: async (name: string, value: string) => { field(name)!.props["onUpdate:modelValue"](value); await settle(); },
    press: async (text: string) => { button(text)!.props.onClick(); await settle(); },
    choose: async (id: string) => { stub("DialogSelect")["onUpdate:modelValue"](id); await settle(); },
    connect: async () => { root.byTag("form")[0]!.props.onSubmit({ preventDefault() {} }); await settle(); await settle(); },
    sentTo: () => [...new Set(calls.map(([, input]) => input.baseUrl))] };
}

test("a service the user chose stays chosen when the key looks like one of another service", async () => {
  const form = await open(settings, DEEPSEEK);
  await form.choose("moonshot");
  await form.type("llm-api-key", SHARED_KEY);
  assert.equal(stub("DialogSelect").modelValue, "moonshot");
  await form.connect();
  assert.deepEqual(form.sentTo(), ["https://api.moonshot.cn/v1"]);
  // Connected: the next key is looked at anew.
  await form.type("llm-api-key", SHARED_KEY);
  assert.equal(stub("DialogSelect").modelValue, "");
});

test("a server of one's own takes a key of any shape, once it was chosen or its address typed", async () => {
  const local = await open(settings, DEEPSEEK);
  await local.choose("lmstudio");
  await local.type("llm-api-key", "sk-lm-0123456789abcdef");
  await local.connect();
  assert.deepEqual(local.sentTo(), ["http://localhost:1234/v1"]);
  const typed = await open(settings, DEEPSEEK);
  await typed.type("llm-base-url", "https://relay.example/v1");
  await typed.type("llm-api-key", "sk-ant-api03-0123456789abcdef");
  await typed.connect();
  assert.deepEqual(typed.sentTo(), ["https://relay.example/v1"]);
});

test("a key of a known service is not sent to the relay or the local server in use before", async () => {
  const relay = await open(settings, RELAY);
  await relay.type("llm-api-key", "sk-ant-api03-0123456789abcdef");
  assert.match(relay.root.text, /看起来是 Claude/u);
  await relay.connect();
  assert.deepEqual(relay.sentTo(), ["https://api.anthropic.com/v1"]);
  const same = await open(settings, RELAY);
  await same.type("llm-api-key", SHARED_KEY);
  assert.equal(stub("DialogSelect").modelValue, "custom", "relays hand out such keys, so this is a new one for it");
  const local = await open(settings, OLLAMA);
  await local.type("llm-api-key", SHARED_KEY);
  await local.connect();
  assert.match(local.root.text, /请先选这个 Key 是哪家的/u);
  assert.deepEqual(local.calls, []);
});

test("connecting can be cancelled or overtaken by a change, and then nothing is saved", async () => {
  for (const giveUp of ["cancel", "change"] as const) {
    let answer: (value: unknown) => void = () => undefined;
    const form = await open(settings, DEEPSEEK, { test: () => new Promise((resolve) => { answer = resolve; }) });
    await form.choose("moonshot");
    await form.type("llm-api-key", "sk-kimi");
    await form.connect();
    assert.match(form.root.text, /正在测试/u);
    if (giveUp === "cancel") await form.press("取消");
    else await form.type("llm-model", "kimi-k2");
    assert.doesNotMatch(form.root.text, /正在测试/u);
    assert.equal(form.button("连接")!.props.disabled, false, "it can be tried again at once");
    answer({ status: "ok", message: "" });
    await settle();
    assert.deepEqual(form.calls.filter(([name]) => name === "save"), [], giveUp);
    assert.doesNotMatch(form.root.text, /已连接 /u);
    assert.equal(form.field("llm-api-key")!.props.modelValue ?? form.field("llm-api-key")!.value, "sk-kimi");
  }
});

test("settings closed while it connects: the pages behind hear about it when it worked", async () => {
  let answer: (value: unknown) => void = () => undefined;
  const form = await open(settings, NOTHING, { test: () => new Promise((resolve) => { answer = resolve; }) });
  await form.choose("deepseek");
  await form.type("llm-api-key", SHARED_KEY);
  await form.connect();
  form.unmount();
  settingsClosed();
  let told = 0;
  const stop = onSettingsClosed(() => { told += 1; });
  answer({ status: "ok", message: "" });
  await settle();
  await settle();
  assert.equal(form.calls.at(-1)![0], "save");
  assert.equal(told, 1);
  stop();
});

test("a warning is read first, and one press then goes on with what was waiting", async () => {
  let [done, went] = [0, 0];
  const form = await open(settings, DEEPSEEK, { test: async () => ({ status: "limited", message: "能连接" }) }, { onDone: () => { done += 1; } });
  await form.connect();
  assert.equal(form.button("继续刚才的操作"), undefined, "nothing waits");
  connectModel(() => { went += 1; });
  await form.connect();
  assert.deepEqual([done, went], [0, 0]);
  await form.press("继续刚才的操作");
  assert.deepEqual([done, went], [1, 1]);
});

test("saving a refused key says that it replaces the one that is saved", async () => {
  const refused = { models: async () => ({ status: "refused", message: PROVIDER_ERRORS.keyRejected }) };
  const form = await open(settings, DEEPSEEK, refused);
  await form.type("llm-api-key", "sk-typo");
  await form.connect();
  assert.ok(form.button("仍然保存，换掉原来的 Key"));
  const first = await open(settings, NOTHING, refused);
  await first.type("llm-api-key", "sk-typo");
  await first.connect();
  assert.ok(first.button("仍然保存"));
});

test("asking for a model name comes with the reason, unless the service simply has no list", async () => {
  const text = async (list: object) => {
    const form = await open(firstPage, NOTHING, { models: async () => list });
    await form.type("llm-api-key", "sk-ant-api03-0123456789abcdef");
    await form.connect();
    return form.root.text;
  };
  assert.match(await text({ status: "unavailable", message: `${PROVIDER_ERRORS.forbidden}\nCountry not supported` }),
    /请填写模型名[^]*是否支持你所在的地区。\nCountry not supported/u);
  assert.doesNotMatch(await text({ status: "unavailable", message: PROVIDER_ERRORS.addressNotFound }), /没有提供模型服务/u);
  assert.match(await text({ status: "ok", baseUrl: "http://localhost:11434/v1", models: [] }), /还没有可以聊天的模型/u);
});

test("a short key on the first page brings the question it needs", async () => {
  const form = await open(firstPage, NOTHING);
  await form.type("llm-api-key", "relay-1");
  const before = stubs("DialogSelect").length;
  await form.connect();
  assert.match(form.root.text, /请先选这个 Key 是哪家的/u);
  assert.equal(stubs("DialogSelect").length, before + 1, "there is something to choose from");
  assert.deepEqual(form.calls, []);
});

test("the address field stays while an address is typed that begins like a known one", async () => {
  const form = await open(firstPage, NOTHING);
  await form.press("选择模型服务商");
  await form.choose("custom");
  for (const part of ["https://api.deepseek.co", "https://api.deepseek.com", "https://api.deepseek.com.relay.example/v1"]) {
    await form.type("llm-base-url", part);
    assert.ok(form.field("llm-base-url"), part);
  }
  await form.type("llm-api-key", "sk-relay-0123456789abcdef");
  await form.connect();
  assert.deepEqual(form.sentTo(), ["https://api.deepseek.com.relay.example/v1"]);
});

test("the name in front of a copied key is dropped, a colon inside a key is not", () => {
  for (const copied of ["API Key：sk-abc", "apiKey: sk-abc", '"api_key": "sk-abc",', "密钥:sk-abc", "OPENAI_API_KEY=sk-abc", "Bearer sk-abc"]) {
    assert.equal(tidyKey(copied), "sk-abc", copied);
  }
  assert.equal(tidyKey("abc123:def456"), "abc123:def456");
});

function pasted(text: string) {
  let prevented = false;
  return { clipboardData: { getData: () => text }, preventDefault: () => { prevented = true; }, get prevented() { return prevented; } };
}

test("a pasted block of settings fills the address, key and model, and one press saves them", async () => {
  const form = await open(firstPage, NOTHING);
  const event = pasted('{"base_url":"https://relay.example/v1","api_key":"sk-relay-0123456789abcdef","model":"m-1"}');
  form.field("llm-api-key")!.props.onPaste(event);
  await settle();
  assert.equal(event.prevented, true);
  assert.ok(form.button("测试并保存"));
  await form.connect();
  assert.deepEqual(form.calls.at(-1), ["save", { baseUrl: "https://relay.example/v1", modelId: "m-1", apiKey: "sk-relay-0123456789abcdef" }]);
});

test("an own address without a list asks for the model name before anything is pressed", async () => {
  const form = await open(firstPage, NOTHING, { models: async () => ({ status: "unavailable", message: "没有列表" }) });
  await form.press("自己填接口地址");
  await form.type("llm-api-key", "sk-relay-0123456789abcdef");
  await form.type("llm-base-url", "https://relay.example/v1");
  form.field("llm-base-url")!.props.onChange();
  await settle();
  assert.match(form.root.text, /没有给出模型列表/u);
  await form.type("llm-model", "m-1");
  assert.ok(form.button("测试并保存"));
  await form.connect();
  assert.equal(form.calls.at(-1)![0], "save");
});

test("a key already in the box is not sent by itself to an address changed afterwards", async () => {
  const asked: string[] = [];
  const form = await open(firstPage, NOTHING, {
    models: async (input: { baseUrl: string }) => { asked.push(input.baseUrl); return { status: "ok", baseUrl: input.baseUrl, models: ["m-1"] }; },
  });
  await form.press("自己填接口地址");
  await form.type("llm-base-url", "https://relay.example/v1");
  await form.type("llm-api-key", "sk-relay-0123456789abcdef");
  form.field("llm-api-key")!.props.onChange();
  await settle();
  await form.type("llm-base-url", "https://elsewhere.example/v1");
  form.field("llm-base-url")!.props.onChange();
  await settle();
  assert.deepEqual(asked, ["https://relay.example/v1"]);
});
