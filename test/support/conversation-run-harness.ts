// Runs real prompts through DesktopAgentRuntime with a faux model, a real
// ConversationStore and real selected files, on the shared Electron stub.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { newConversationStore, removeHarnessUserData } from "./desktop-agent-runtime-harness.js";

const { fauxAssistantMessage, fauxProvider } = await import("@earendil-works/pi-ai/providers/faux");
const { createCooltoAgent } = await import("../../src/agent/create-agent.js");
const { AgentContextFactory } = await import("../../src/desktop/main/agent-context-factory.js");
const { DesktopAgentRuntime } = await import("../../src/desktop/main/agent-runtime.js");
const { ConversationSelectedFiles } = await import("../../src/desktop/main/conversation-selected-files.js");

export { ConversationSelectedFiles, fauxAssistantMessage, newConversationStore };
export type Runtime = InstanceType<typeof DesktopAgentRuntime>;
export type Store = ReturnType<typeof newConversationStore>;
type AgentOptions = Parameters<typeof createCooltoAgent>[0];
type FauxResponses = Parameters<ReturnType<typeof fauxProvider>["setResponses"]>[0];

const files = await mkdtemp(join(tmpdir(), "coolto-conversation-run-"));

export async function removeConversationRunFiles(): Promise<void> {
  await removeHarnessUserData();
  await rm(files, { recursive: true, force: true, maxRetries: 5 });
}

export async function attachFile(
  selected: InstanceType<typeof ConversationSelectedFiles>,
  conversationId: string,
  filename: string,
): Promise<void> {
  const path = join(files, filename);
  await writeFile(path, "# 项目\n负责订单系统。", "utf8");
  await selected.replace(conversationId, path);
}

export const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A model reply stamped when it is produced, like a real provider's. */
export const reply = (...args: Parameters<typeof fauxAssistantMessage>) => async () => {
  await pause(10);
  return { ...fauxAssistantMessage(...args), timestamp: Date.now() };
};

export function fauxAgent(responses: FauxResponses, options: AgentOptions = {}) {
  const faux = fauxProvider({ tokensPerSecond: 0 });
  faux.setResponses(responses);
  const agent = createCooltoAgent({ tools: [], ...options }, {
    model: faux.getModel(), streamFn: faux.provider.streamSimple.bind(faux.provider),
  });
  return { faux, agent };
}

export function contextFor(agent: unknown, overrides: object = {}): object {
  return {
    agent,
    scopeTools: async () => undefined,
    workspaceStore: { latest: () => undefined },
    artifactIdByCandidate: new Map(),
    currentUserMessage: { timestamp: undefined },
    refreshProfilePreferenceContext: async () => undefined,
    ...overrides,
  };
}

export function conversationRuntime(
  contexts: (conversationId: string) => object,
  store: Store,
  options: {
    selectedFiles?: InstanceType<typeof ConversationSelectedFiles>;
    threshold?: () => Promise<number | undefined>;
  } = {},
): Runtime {
  AgentContextFactory.prototype.create = ((id: string) => contexts(id)) as never;
  const stub = {} as never;
  const args: unknown[] = [
    stub, "owner-a", store, stub, { isDestroyed: () => true, send: () => undefined },
    stub, options.selectedFiles ?? { list: () => [] }, ...Array.from({ length: 22 }, () => stub),
    options.threshold ?? (async () => undefined), async () => ({ ok: true, message: "" }), () => undefined,
  ];
  return new (DesktopAgentRuntime as unknown as new (...input: unknown[]) => Runtime)(...args);
}
