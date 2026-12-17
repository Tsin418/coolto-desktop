// Builds a DesktopAgentRuntime around a fake conversation context and a faux
// model, with electron stubbed, so runtime Stop/approval/release behaviour can
// be tested without Electron.
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const userData = await mkdtemp(join(tmpdir(), "coolto-runtime-harness-"));
(globalThis as Record<string, unknown>).__cooltoRuntimeHarnessStub = {
  app: { getPath: () => userData, isPackaged: false, getVersion: () => "0.0.0", on: () => undefined },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const electronNames = ["BrowserWindow", "IpcMain", "Notification", "Session", "WebContents",
  "WebContentsView", "contextBridge", "dialog", "ipcMain", "ipcRenderer", "session", "shell", "webUtils"];
const stubSource = [
  "const stub = globalThis.__cooltoRuntimeHarnessStub;",
  "export const app = stub.app; export const safeStorage = stub.safeStorage;",
  ...electronNames.map((name) => `export const ${name} = {};`),
  "export default { app: stub.app, safeStorage: stub.safeStorage };",
].join("\n");
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { fauxAssistantMessage, fauxProvider } = await import("@earendil-works/pi-ai/providers/faux");
const { createCooltoAgent } = await import("../../src/agent/create-agent.js");
const { AgentContextFactory } = await import("../../src/desktop/main/agent-context-factory.js");
const { DesktopAgentRuntime } = await import("../../src/desktop/main/agent-runtime.js");
const { ConversationStore } = await import("../../src/desktop/main/conversation-store.js");

export { ConversationStore };
export type Runtime = InstanceType<typeof DesktopAgentRuntime>;
type AgentOptions = Parameters<typeof createCooltoAgent>[0];

export const removeHarnessUserData = () => rm(userData, { recursive: true, force: true, maxRetries: 5 });

export function newConversationStore(): InstanceType<typeof ConversationStore> {
  return new ConversationStore("https://api.example", "owner-a");
}

/** `create` is called whenever the runtime builds a conversation context. */
export function runtimeWith(
  create: () => object,
  store: InstanceType<typeof ConversationStore>,
  threshold = async () => undefined as number | undefined,
): Runtime {
  AgentContextFactory.prototype.create = () => create() as never;
  const stub = {} as never;
  const args: unknown[] = [
    stub, "owner-a", store, stub, { isDestroyed: () => true, send: () => undefined },
    stub, { list: () => [] }, ...Array.from({ length: 22 }, () => stub),
    threshold, async () => ({ ok: true, message: "" }), () => undefined,
  ];
  return new (DesktopAgentRuntime as unknown as new (...input: unknown[]) => Runtime)(...args);
}

/**
 * A context whose Nth profile refresh blocks until released. Refresh 1 is the
 * first-use context load, 2 the prompt setup, 3 executeAgentPrompt's setup.
 */
export function blockingContext(blockedRefresh: number, agentOptions: AgentOptions = {}) {
  const faux = fauxProvider({ tokensPerSecond: 0 });
  faux.setResponses([fauxAssistantMessage("the model ran"), fauxAssistantMessage("the model ran again")]);
  const agent = createCooltoAgent({ tools: [], ...agentOptions }, {
    model: faux.getModel(), streamFn: faux.provider.streamSimple.bind(faux.provider),
  });
  const entered = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  let refreshes = 0;
  const context = {
    agent,
    scopeTools: async () => undefined,
    workspaceStore: { latest: () => undefined },
    artifactIdByCandidate: new Map(),
    currentUserMessage: { timestamp: undefined },
    refreshProfilePreferenceContext: async () => {
      refreshes += 1;
      if (refreshes === blockedRefresh) { entered.resolve(); await gate.promise; }
      return undefined;
    },
  };
  return { faux, agent, context, entered: entered.promise, release: () => gate.resolve() };
}
