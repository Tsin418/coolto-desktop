import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// The stored API key is sent to the configured address as a Bearer token, and the address
// is shown back in Settings, so it must be an http(s) URL without embedded credentials.
(globalThis as Record<string, unknown>).__cooltoAiBaseUrlStub = {
  app: { getPath: () => tmpdir() },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubSource = "const stub = globalThis.__cooltoAiBaseUrlStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

for (const name of ["LLM_API_KEY", "OPENAI_API_KEY", "DEEPSEEK_API_KEY", "LLM_BASE_URL", "OPENAI_BASE_URL", "LLM_MODEL", "COOLTO_MODEL"]) {
  delete process.env[name];
}
const { registerAiProviderIpc } = await import("../src/desktop/main/ai-provider-ipc.js");
const { ElectronAiProviderStore } = await import("../src/desktop/main/ai-provider-store.js");
const { resolveAiProviderConfig } = await import("../src/ai-provider-runtime.js");

type Handler = (event: unknown, ...args: unknown[]) => unknown;
type Invoke = (channel: string, ...args: unknown[]) => Promise<unknown>;
const SAVED = { baseUrl: "https://api.example.com/v1", modelId: "model-a", apiKey: "sk-real" };

async function withIpc(run: (invoke: Invoke, store: InstanceType<typeof ElectronAiProviderStore>) => Promise<void>) {
  const userData = await mkdtemp(join(tmpdir(), "coolto-ai-base-url-"));
  const store = new ElectronAiProviderStore(userData);
  const handlers = new Map<string, Handler>();
  registerAiProviderIpc({ handle: (channel: string, handler: Handler) => handlers.set(channel, handler) } as never, store);
  try {
    await run(async (channel, ...args) => handlers.get(channel)!({}, ...args), store);
  } finally {
    await rm(userData, { recursive: true, force: true, maxRetries: 5 });
  }
}

const REJECTED = [
  "file:///etc/passwd",
  "javascript:alert(1)",
  "data:text/plain,hi",
  "ftp://api.example.com/v1",
  "ws://api.example.com/v1",
  "https://user:pass@api.example.com/v1",
  "https://user@api.example.com/v1",
  "https://:pass@api.example.com/v1",
  "api.example.com/v1",
  "not a url",
  `https://api.example.com/${"a".repeat(2_100)}`,
];

test("non-http(s), credential-bearing, unparsable or oversized addresses are refused", () => withIpc(async (invoke, store) => {
  await invoke("ai-provider:save", SAVED);
  for (const baseUrl of REJECTED) {
    await assert.rejects(
      Promise.resolve().then(() => invoke("ai-provider:save", { baseUrl, modelId: "model-b", apiKey: "sk-other" })),
      /接口地址/u,
      `accepted ${JSON.stringify(baseUrl.slice(0, 60))}`,
    );
    await assert.rejects(store.save({ baseUrl, modelId: "model-b" }), /接口地址/u);
  }
  const stored = await store.load();
  assert.deepEqual({ baseUrl: stored.baseUrl, modelId: stored.modelId, apiKey: stored.apiKey }, SAVED);
  const live = resolveAiProviderConfig({});
  assert.deepEqual({ baseUrl: live.baseUrl, modelId: live.modelId, apiKey: live.apiKey }, SAVED);
}));

test("http and https endpoints are accepted, including local and plain-http gateways", () => withIpc(async (invoke) => {
  for (const baseUrl of [
    "https://api.openai.com/v1",
    "https://api.deepseek.com",
    "http://localhost:11434/v1",
    "http://127.0.0.1:8080/v1",
    "http://203.0.113.9/v1",
    "HTTPS://API.EXAMPLE.COM/v1",
    `https://api.example.com/${"a".repeat(1_900)}`,
  ]) {
    const view = await invoke("ai-provider:save", { baseUrl, modelId: "model-a", apiKey: "sk-real" });
    assert.deepEqual(view, { baseUrl, modelId: "model-a", hasApiKey: true });
    assert.equal(resolveAiProviderConfig({}).baseUrl, baseUrl);
  }
}));

test("surrounding spaces are still trimmed from an accepted address", () => withIpc(async (invoke) => {
  const view = await invoke("ai-provider:save", { baseUrl: "  https://api.example.com/v1 ", modelId: "m", apiKey: "sk" });
  assert.deepEqual(view, { baseUrl: "https://api.example.com/v1", modelId: "m", hasApiKey: true });
}));

test("an empty address still means the default address", () => withIpc(async (invoke) => {
  for (const baseUrl of ["", "   "]) {
    const view = await invoke("ai-provider:save", { baseUrl, modelId: "m", apiKey: "sk" }) as { baseUrl: string };
    assert.equal(view.baseUrl, "https://api.deepseek.com");
  }
}));
