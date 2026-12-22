import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import { newConversationStore, removeHarnessUserData, runtimeWith } from "./support/desktop-agent-runtime-harness.js";
import { analysisArguments, localData } from "./support/match-report-fixture.js";
import { answerText, answerToolCall, clearProviderEnv, startProviderMock } from "./support/provider-mock-server.js";

clearProviderEnv();
const { AgentContextFactory } = await import("../src/desktop/main/agent-context-factory.js");
const { ElectronAiProviderStore, clearStoredAiProvider } = await import("../src/desktop/main/ai-provider-store.js");
const realCreate = AgentContextFactory.prototype.create;

/** Stands in for every host service the factory only hands on. */
const anything: never = new Proxy(function noop() {} as never, {
  get: (_target, key) => key === Symbol.toPrimitive ? () => "" : key === "then" ? undefined : anything,
  apply: () => anything, construct: () => anything,
} as ProxyHandler<never>);

after(removeHarnessUserData);

test("a match report names the model that wrote it, not the one the conversation was opened with", async () => {
  const data = localData();
  const userData = await mkdtemp(join(tmpdir(), "coolto-report-model-"));
  const mock = await startProviderMock();
  const conversations = newConversationStore();
  const { id } = await conversations.create();
  const settings = new ElectronAiProviderStore(userData);
  let context: ReturnType<typeof realCreate> | undefined;
  const runtime = runtimeWith(() => {
    const deps = new Proxy({}, { get: (_target, key) => key === "agentHarness"
      ? { tasks: { findRunningByConversation: async () => undefined } }
      : key === "jds" ? data.jds : key === "experiences" ? data.experiences : anything });
    context = realCreate.call(new AgentContextFactory(deps as never), id);
    context.refreshProfilePreferenceContext = async () => undefined as never;
    return context;
  }, conversations);
  try {
    await settings.save({ baseUrl: mock.baseUrl, modelId: "model-one", apiKey: "key-one" });
    await runtime.prompt({ conversationId: id, text: "你好" });
    await settings.save({ baseUrl: mock.baseUrl, modelId: "model-two", apiKey: "key-one" });
    mock.answer(answerToolCall("prepare_match_analysis", analysisArguments(data)), answerText("done"));
    await runtime.prompt({ conversationId: id, text: "帮我匹配这个岗位" });
    assert.equal(context!.matchReportStore.getLatest()?.report.meta.modelId, "model-two");
  } finally {
    await clearStoredAiProvider(userData);
    await mock.close();
    await rm(userData, { recursive: true, force: true, maxRetries: 5 });
  }
});
