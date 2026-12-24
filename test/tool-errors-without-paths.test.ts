import assert from "node:assert/strict";
import { readFile, rm, mkdtemp } from "node:fs/promises";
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
const anything: never = new Proxy(function noop() {} as never, {
  get: (_target, key) => key === Symbol.toPrimitive ? () => "" : key === "then" ? undefined : anything,
  apply: () => anything, construct: () => anything,
} as ProxyHandler<never>);

after(removeHarnessUserData);

test("a file that cannot be opened does not tell the model service where the user keeps files", async () => {
  const data = localData();
  const userData = await mkdtemp(join(tmpdir(), "coolto-tool-paths-"));
  const missing = join(userData, "Chen Xiaoyu", "job.json");
  const mock = await startProviderMock();
  const conversations = newConversationStore();
  const { id } = await conversations.create();
  const settings = new ElectronAiProviderStore(userData);
  const jds = { ...data.jds, getJd: async () => { await readFile(missing); } };
  const runtime = runtimeWith(() => {
    const deps = new Proxy({}, { get: (_target, key) => key === "agentHarness"
      ? { tasks: { findRunningByConversation: async () => undefined }, runtimeProjection: { finish: () => undefined } }
      : key === "jds" ? jds : key === "experiences" ? data.experiences : anything });
    const context = realCreate.call(new AgentContextFactory(deps as never), id);
    context.refreshProfilePreferenceContext = async () => undefined as never;
    return context;
  }, conversations);
  try {
    await settings.save({ baseUrl: mock.baseUrl, modelId: "model-one", apiKey: "key-one" });
    mock.answer(answerToolCall("prepare_match_analysis", analysisArguments(data)), answerText("done"));
    await runtime.prompt({ conversationId: id, text: "帮我匹配这个岗位" });
    const sent = JSON.stringify(mock.requests.at(-1));
    assert.match(sent, /ENOENT[^"]*job\.json/u);
    assert.doesNotMatch(sent, /Chen Xiaoyu|coolto-tool-paths-/u);
  } finally {
    await clearStoredAiProvider(userData);
    await mock.close();
    await rm(userData, { recursive: true, force: true, maxRetries: 5 });
  }
});
