import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { newConversationStore, runtimeWith } from "./desktop-agent-runtime-harness.js";
import { clearProviderEnv, startProviderMock, type ProviderMock } from "./provider-mock-server.js";

// A conversation as the app builds it, with a loopback server in place of the model service.
clearProviderEnv();
const { AgentContextFactory } = await import("../../src/desktop/main/agent-context-factory.js");
const { ElectronAiProviderStore, clearStoredAiProvider } = await import("../../src/desktop/main/ai-provider-store.js");
const realCreate = AgentContextFactory.prototype.create;

/** Stands in for every host service the factory only hands on. */
const anything: never = new Proxy(function noop() {} as never, {
  get: (_target, key) => key === Symbol.toPrimitive ? () => "" : key === "then" ? undefined : anything,
  apply: () => anything, construct: () => anything,
} as ProxyHandler<never>);

function openContext(id: string) {
  const agentHarness = new Proxy({ tasks: { findRunningByConversation: async () => undefined } }, {
    get: (target, key) => key === "tasks" ? target.tasks : anything });
  const deps = new Proxy({}, { get: (_target, key) => key === "agentHarness" ? agentHarness : anything });
  const context = realCreate.call(new AgentContextFactory(deps as never), id);
  context.refreshProfilePreferenceContext = async () => undefined as never;
  return context;
}

export interface RealConversation {
  say(text: string): Promise<unknown>;
  save(provider: { baseUrl: string; modelId: string; apiKey?: string; contextWindow?: number }): Promise<unknown>;
  context(): ReturnType<typeof openContext>;
  mocks: [ProviderMock, ProviderMock];
}

export async function withConversation(run: (input: RealConversation) => Promise<void>): Promise<void> {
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
