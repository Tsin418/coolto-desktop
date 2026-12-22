import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import { newConversationStore, removeHarnessUserData, runtimeWith } from "./support/desktop-agent-runtime-harness.js";
import { answerText, answerToolCall, clearProviderEnv, startProviderMock,
  type ProviderMock } from "./support/provider-mock-server.js";

// The conversation context is cached. It kept the address, model and key of the moment it
// was built, so a conversation opened before the key was saved failed for good, and later
// changes in Settings never reached an open conversation.
clearProviderEnv();
const { AgentContextFactory } = await import("../src/desktop/main/agent-context-factory.js");
const { ElectronAiProviderStore, clearStoredAiProvider } = await import("../src/desktop/main/ai-provider-store.js");
const { setAiProviderOverride } = await import("../src/ai-provider-runtime.js");
const realCreate = AgentContextFactory.prototype.create;
const NOT_CONFIGURED = "尚未配置 AI 模型接口，请在「设置 → AI 接口」填写接口地址、模型名和 API Key。";

/** Stands in for every host service the factory only hands on. */
const anything: never = new Proxy(function noop() {} as never, {
  get: (_target, key) => key === Symbol.toPrimitive ? () => "" : key === "then" ? undefined : anything,
  apply: () => anything, construct: () => anything,
} as ProxyHandler<never>);

function openContext(id: string) {
  const deps = new Proxy({}, { get: (_target, key) =>
    key === "agentHarness" ? { tasks: { findRunningByConversation: async () => undefined } } : anything });
  const context = realCreate.call(new AgentContextFactory(deps as never), id);
  context.refreshProfilePreferenceContext = async () => undefined as never;
  return context;
}

async function withConversation(run: (input: {
  say: (text: string) => Promise<unknown>;
  save: (provider: { baseUrl: string; modelId: string; apiKey?: string; contextWindow?: number }) => Promise<unknown>;
  context: () => ReturnType<typeof openContext>;
  mocks: [ProviderMock, ProviderMock];
}) => Promise<void>): Promise<void> {
  const userData = await mkdtemp(join(tmpdir(), "coolto-saved-provider-"));
  const mocks: [ProviderMock, ProviderMock] = [await startProviderMock(), await startProviderMock()];
  const conversations = newConversationStore();
  const { id } = await conversations.create();
  let context: ReturnType<typeof openContext> | undefined;
  const runtime = runtimeWith(() => context = openContext(id), conversations);
  const settings = new ElectronAiProviderStore(userData);
  try {
    await run({ say: (text) => runtime.prompt({ conversationId: id, text }),
      save: (provider) => settings.save(provider), context: () => context!, mocks });
  } finally {
    await clearStoredAiProvider(userData);
    await Promise.all(mocks.map((mock) => mock.close()));
    await rm(userData, { recursive: true, force: true, maxRetries: 5 });
  }
}
const sent = (mock: ProviderMock) => mock.requests.map((request) =>
  [request.body.model, request.headers.authorization]);

after(removeHarnessUserData);

test("a conversation opened before the key was saved works as soon as it is saved", () =>
  withConversation(async ({ say, save, mocks: [mock] }) => {
    const realFetch = globalThis.fetch;
    let requests = 0;
    globalThis.fetch = (async () => { requests += 1; throw new Error("no request may be sent"); }) as typeof fetch;
    try {
      await assert.rejects(say("你好"), (error: Error) => error.message === NOT_CONFIGURED);
    } finally { globalThis.fetch = realFetch; }
    assert.equal(requests, 0);

    await save({ baseUrl: mock.baseUrl, modelId: "model-one", apiKey: "key-one" });
    await say("现在呢");
    assert.deepEqual(sent(mock), [["model-one", "Bearer key-one"]]);
  }));

test("an open conversation follows a changed address, model and key together", () =>
  withConversation(async ({ say, save, mocks: [first, second] }) => {
    await save({ baseUrl: first.baseUrl, modelId: "model-one", apiKey: "key-one" });
    await say("第一条");
    await save({ baseUrl: second.baseUrl, modelId: "model-two", apiKey: "key-two" });
    await say("第二条");
    assert.deepEqual(sent(first), [["model-one", "Bearer key-one"]]);
    assert.deepEqual(sent(second), [["model-two", "Bearer key-two"]]);
  }));

test("a save during a running turn applies to the next turn, not to its later requests", () =>
  withConversation(async ({ say, save, mocks: [first, second] }) => {
    await save({ baseUrl: first.baseUrl, modelId: "model-one", apiKey: "key-one" });
    first.answer(async (request, response) => {
      await save({ baseUrl: second.baseUrl, modelId: "model-two", apiKey: "key-two" });
      await answerToolCall("tool_that_does_not_exist", { q: "x" })(request, response);
    }, answerText("done"));
    await say("第一条");
    assert.deepEqual(sent(first), [["model-one", "Bearer key-one"], ["model-one", "Bearer key-one"]]);
    assert.deepEqual(sent(second), []);
    await say("第二条");
    assert.deepEqual(sent(second), [["model-two", "Bearer key-two"]]);
  }));

test("compaction uses the turn's address, model, key and window, also when Settings change meanwhile", () =>
  withConversation(async ({ say, save, context, mocks: [first, second] }) => {
    // The default address is DeepSeek with its 1M window; an unlisted model gets a smaller one.
    await say("建立上下文").catch(() => undefined);
    const windowBefore = context().compaction!.model!.contextWindow;
    // Small enough that the 20,000 tokens below do not fit next to the instructions.
    await save({ baseUrl: first.baseUrl, modelId: "model-one", apiKey: "key-one", contextWindow: 44_000 });
    context().agent.replaceMessages([
      { role: "user", content: [{ type: "text", text: "x".repeat(80_000) }], timestamp: 1 }]);
    first.answer(async (request, response) => {
      await save({ baseUrl: second.baseUrl, modelId: "model-two", apiKey: "key-two" });
      await answerText("SUMMARY")(request, response);
    }, answerText("answer"));
    await say("继续");
    assert.equal(context().agent.getMessages()[0]?.role, "compactionSummary");
    assert.deepEqual(sent(first), [["model-one", "Bearer key-one"], ["model-one", "Bearer key-one"]],
      "the summary and the answer are the same turn");
    assert.deepEqual(sent(second), []);
    assert.equal(context().compaction!.model!.id, "model-two", "the next turn compacts for the new model");
    assert.notEqual(context().compaction!.model!.contextWindow, windowBefore);
  }));

test("an approval's follow-up answer is a new turn too", () =>
  withConversation(async ({ say, save, context, mocks: [first, second] }) => {
    await save({ baseUrl: first.baseUrl, modelId: "model-one", apiKey: "key-one" });
    await say("第一条");
    await save({ baseUrl: second.baseUrl, modelId: "model-two", apiKey: "key-two" });
    // resolveAgentApproval binds its own Stop signal and prompts the agent directly.
    const unbind = context().agent.bindRunSignal(new AbortController().signal);
    try { await context().agent.prompt("继续"); } finally { unbind(); }
    assert.deepEqual(sent(first), [["model-one", "Bearer key-one"]]);
    assert.deepEqual(sent(second), [["model-two", "Bearer key-two"]]);
  }));

test("a local server without a key never receives the key of the address used before", () =>
  withConversation(async ({ say, save, mocks: [first, second] }) => {
    await save({ baseUrl: first.baseUrl, modelId: "model-one", apiKey: "key-one" });
    await say("第一条");
    setAiProviderOverride({ baseUrl: second.baseUrl, modelId: "model-two", apiKey: "" });
    await say("第二条");
    assert.deepEqual(sent(second), [["model-two", undefined]]);
  }));
