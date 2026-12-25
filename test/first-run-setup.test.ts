import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { ref } from "vue";

import { mountComposable, settle as tick } from "./support/renderer-mount.js";
import { mountSfc, registerSfc, settle, stub, stubs } from "./support/tracker-sfc.js";

// The app used to open with a tour that took the whole window, and the key was asked for five steps later.
registerSfc(["FirstRunSetup", "ConnectAnswer", "ModelPicker", "ProviderKeyField"]);
const NO_MODEL = { baseUrl: "https://api.deepseek.com", modelId: "deepseek-flash", hasApiKey: false };
const at = (step: string, state = "in_progress") => ({ version: 1, state, step, conversationId: null, completedAt: null });
const host = { provider: NO_MODEL as Record<string, unknown>, status: at("welcome", "not_started") as Record<string, unknown>, calls: [] as string[] };
(globalThis as unknown as { window: unknown }).window = { coolto: {
  browser: { close: async () => undefined },
  profile: { get: async () => ({ fullName: "Real User" }) },
  aiProvider: { get: async () => host.provider },
  onboarding: {
    status: async () => host.status,
    start: async () => { host.calls.push("start"); host.status = at("welcome"); return { status: host.status, conversation: null }; },
    restart: async () => { host.calls.push("restart"); host.status = at("welcome", "not_started"); },
    skip: async () => { host.calls.push("skip"); host.status = at("completed", "completed"); return { status: host.status, conversation: null }; },
  },
} };
const renderer = "../src/desktop/renderer/src/";
const page = (await import(`${renderer}onboarding/FirstRunSetup.vue`)).default;
const { useOnboarding } = await import(`${renderer}onboarding/use-onboarding.js`);
const { settingsClosed } = await import(`${renderer}settings/open-settings.js`);

async function start(provider: Record<string, unknown>, status: Record<string, unknown>) {
  Object.assign(host, { provider, status, calls: [] });
  const chats: string[] = [];
  const { result, unmount } = mountComposable(() => useOnboarding({
    workspaceOpen: ref(true), workspaceReady: ref(true),
    fillProgress: { lastOutcome: ref(), dismissOutcome: () => undefined },
    activeView: ref("library"), artifactOpen: ref(false), activeArtifactType: ref(""),
    resumeWorkspace: { clear: () => undefined, loadDrafts: async () => undefined, drafts: ref([]), flushPendingEdits: async () => true },
    createChat: async () => { chats.push("new"); }, reloadConversation: async () => undefined,
  } as never)) as { result: any; unmount(): void };
  await tick();
  await tick();
  return { app: result, chats, unmount };
}

test("the first start asks for a key and does not start the tour", async () => {
  for (const status of [at("welcome", "not_started"), at("welcome")]) {
    const { app, chats, unmount } = await start(NO_MODEL, status);
    assert.deepEqual([app.setup.value, app.active.value, app.blocking.value, host.calls], [true, false, true, []]);
    await app.leaveSetup();
    assert.deepEqual([app.blocking.value, host.calls, chats], [false, ["skip"], ["new"]], "it does not come back at the next start");
    unmount();
  }
});

test("with a model already there the chat opens at once", async () => {
  for (const provider of [{ ...NO_MODEL, hasApiKey: true }, { ...NO_MODEL, baseUrl: "http://localhost:11434/v1" }]) {
    const { app, unmount } = await start(provider, at("welcome", "not_started"));
    assert.deepEqual([app.setup.value, app.active.value, app.blocking.value, host.calls], [false, false, false, ["skip"]]);
    unmount();
  }
});

test("the example runs when asked for, and leads back to the key while there is none", async () => {
  const { app, unmount } = await start(NO_MODEL, at("welcome", "not_started"));
  await app.startTour();
  assert.deepEqual([app.setup.value, app.active.value], [false, true]);
  await app.skip();
  assert.deepEqual([app.setup.value, app.active.value, app.blocking.value], [true, false, true]);
  await app.leaveSetup();
  assert.equal(app.blocking.value, false);

  await app.restart();
  assert.deepEqual([app.setup.value, app.active.value], [false, true], "from the settings the example starts directly");
  await app.skip();
  assert.equal(app.blocking.value, false);
  unmount();
});

test("a model connected in the settings leaves nothing to ask for", async () => {
  const { app, unmount } = await start(NO_MODEL, at("welcome", "not_started"));
  settingsClosed();
  await tick();
  assert.equal(app.setup.value, true);
  host.provider = { ...NO_MODEL, hasApiKey: true };
  settingsClosed();
  await tick();
  await tick();
  assert.equal(app.blocking.value, false);
  unmount();
});

async function open(over: Record<string, unknown> = {}) {
  const events: string[] = [];
  const calls: Array<[string, any]> = [];
  const note = (name: string, answer: (input: any) => unknown) => async (input: any) => { calls.push([name, input]); return answer(input); };
  const api = { shell: { openExternal: note("open", () => undefined) }, aiProvider: {
    get: async () => NO_MODEL,
    models: note("models", (input) => ({ status: "ok", baseUrl: input.baseUrl, models: ["qwen3.7-plus", "deepseek-flash"] })),
    test: note("test", () => ({ status: "ok", message: "" })),
    save: note("save", (input) => ({ baseUrl: input.baseUrl, modelId: input.modelId, hasApiKey: true })),
    ...over,
  } };
  const listeners = Object.fromEntries(["connected", "tour", "restore", "later"].map((name) =>
    [`on${name[0]!.toUpperCase()}${name.slice(1)}`, () => events.push(name)]));
  const { root } = mountSfc(page, { api, busy: false, ...listeners });
  await settle();
  const press = async (text: string) => {
    root.byTag("button").find((node) => node.text.trim() === text)!.props.onClick();
    await settle();
  };
  const paste = async (key: string) => { root.byTag("input")[0]!.props["onUpdate:modelValue"](key); await settle(); };
  const connect = async () => { root.byTag("form")[0]!.props.onSubmit({ preventDefault() {} }); await settle(); await settle(); };
  return { root, events, calls, press, paste, connect };
}
const hex = (length: number) => randomBytes(length).toString("hex").slice(0, length);

test("one key and one button are enough", async () => {
  const { root, events, calls, paste, connect } = await open();
  assert.deepEqual(root.byTag("input").map((node) => node.props.name), ["llm-api-key"], "nothing else is asked");
  assert.equal(root.byTag("input")[0]!.focused, 1, "a key can be pasted without a click");
  await paste(` sk-or-v1-${hex(64)}\n`);
  assert.match(root.text, /看起来是 OpenRouter 的 Key/u);
  await connect();
  assert.deepEqual(calls.map(([name]) => name), ["models", "test", "save"]);
  assert.equal(calls[0]![1].baseUrl, "https://openrouter.ai/api/v1");
  assert.doesNotMatch(calls[0]![1].apiKey, /\s/u);
  assert.deepEqual(events, ["connected"]);
});

test("a key of several services is sent nowhere before the user says which one it is", async () => {
  const { root, events, calls, paste, connect, press } = await open();
  await paste(`sk-${hex(32)}`);
  await connect();
  assert.match(root.text, /请先选这个 Key 是哪家的/u);
  assert.equal(calls.length, 0);
  await press("DeepSeek");
  await connect();
  assert.deepEqual([...new Set(calls.map((call) => call[1].baseUrl))], ["https://api.deepseek.com"]);
  assert.deepEqual(events, ["connected"]);
});

test("without a key nothing is reported as connected", async () => {
  const { root, events, calls, connect } = await open();
  await connect();
  assert.match(root.text, /请粘贴 API Key/u);
  assert.deepEqual([events, calls], [[], []]);
});

test("a local model needs no key, and an unknown key can be given to any service", async () => {
  const { events, calls, press, paste, connect } = await open();
  await press("选择模型服务商");
  stub("DialogSelect")["onUpdate:modelValue"]("ollama");
  await settle();
  await connect();
  assert.deepEqual(calls.at(-1), ["save", { baseUrl: "http://localhost:11434/v1", modelId: "deepseek-flash" }]);
  assert.deepEqual(events, ["connected"]);
  await paste("");

  const other = await open();
  await other.paste("a-key-of-another-shape");
  assert.equal(stubs("DialogSelect").length > 0, true, "the question comes with the key");
});

test("after a failure the key stays, and it can be saved anyway", async () => {
  const { root, events, calls, paste, press, connect } = await open({
    models: async () => ({ status: "refused", message: "连接不上模型服务。请在「设置 → AI 接口」核对接口地址，并检查网络或代理。" }) });
  const key = `sk-ant-${hex(60)}`;
  await paste(key);
  await connect();
  assert.match(root.text, /连接不上这个服务/u);
  assert.deepEqual(events, []);
  await press("仍然保存");
  assert.match(root.text, /请填写模型名/u);
  root.byTag("input").find((node) => node.props.name === "llm-model")!.props["onUpdate:modelValue"]("claude-haiku-5-5");
  await settle();
  await connect();
  await press("仍然保存");
  assert.equal(calls.at(-1)![1].apiKey, key);
  assert.match(root.text, /还没有测试通过/u);
  assert.deepEqual(events, [], "the note is read first");
  await press("开始使用");
  assert.deepEqual(events, ["connected"]);
});

test("the other ways in are one press each", async () => {
  const { events, calls, press } = await open();
  await press("先看示例");
  await press("从另一台电脑恢复");
  await press("先不连接，进去看看");
  assert.deepEqual(events, ["tour", "restore", "later"]);
  await press("去 DeepSeek 创建");
  assert.deepEqual(calls, [["open", "https://platform.deepseek.com/api_keys"]]);
});

test("the first page changes language with one press", async () => {
  const { appLocale, knownTexts } = await import(`${renderer}i18n/locale.js`);
  const { root, press } = await open();
  const pressed = () => root.byTag("button").filter((node) => node.props["aria-pressed"] === true).map((node) => node.text.trim());
  assert.deepEqual(pressed(), ["中文"]);
  await press("English");
  assert.deepEqual([appLocale.value, pressed()], ["en-US", ["English"]]);
  await press("中文");
  assert.equal(appLocale.value, "zh-CN");
  // An English reader is told nothing about where it is easy to sign up.
  const reason = knownTexts()["推荐它：国内可直接注册，按用量付费，价格低，支持 Coolto 需要的工具调用。"]!;
  assert.doesNotMatch(reason, /China/iu);
});

test("the language switch is only as wide as its two names", async () => {
  const { readFile } = await import("node:fs/promises");
  const css = await readFile(new URL("../src/desktop/renderer/src/styles/connect-model.css", import.meta.url), "utf8");
  // The card is a flex column, which stretches a child that only says justify-self.
  assert.match(css, /\.first-run-language \{ align-self: flex-end; \}/u);
});
