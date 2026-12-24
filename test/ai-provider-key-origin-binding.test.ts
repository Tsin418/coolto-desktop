import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// The settings page leaves the key field empty to mean "keep the saved key". With only the
// address changed, the next model call then sent the saved key to the new host.
(globalThis as Record<string, unknown>).__cooltoAiOriginStub = {
  app: { getPath: () => tmpdir() },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubSource = "const stub = globalThis.__cooltoAiOriginStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const ENV_NAMES = ["LLM_API_KEY", "OPENAI_API_KEY", "DEEPSEEK_API_KEY", "LLM_BASE_URL", "OPENAI_BASE_URL", "LLM_MODEL", "COOLTO_MODEL"];
for (const name of ENV_NAMES) delete process.env[name];
const { registerAiProviderIpc } = await import("../src/desktop/main/ai-provider-ipc.js");
const { ElectronAiProviderStore } = await import("../src/desktop/main/ai-provider-store.js");
const { resolveAiProviderConfig } = await import("../src/ai-provider-runtime.js");

type Handler = (event: unknown, ...args: unknown[]) => unknown;
type Save = (baseUrl: string, apiKey?: string, modelId?: string) => Promise<unknown>;
const KEY = "sk-saved";

async function withSettings(run: (save: Save, userData: string) => Promise<void>): Promise<void> {
  const userData = await mkdtemp(join(tmpdir(), "coolto-ai-origin-"));
  const handlers = new Map<string, Handler>();
  registerAiProviderIpc({ handle: (channel: string, handler: Handler) => handlers.set(channel, handler) } as never,
    new ElectronAiProviderStore(userData));
  try {
    await run(async (baseUrl, apiKey, modelId = "model-a") => handlers.get("ai-provider:save")!({}, {
      baseUrl, modelId, ...(apiKey === undefined ? {} : { apiKey }),
    }), userData);
  } finally {
    await rm(userData, { recursive: true, force: true, maxRetries: 5 });
  }
}

const live = () => { const { baseUrl, apiKey, modelId } = resolveAiProviderConfig({}); return { baseUrl, apiKey, modelId }; };

for (const [name, saved, next] of [
  ["another host", "https://api.example.com/v1", "https://other.example/v1"],
  ["a subdomain of the same site", "https://api.example.com/v1", "https://eu.api.example.com/v1"],
  ["another port", "https://api.example.com/v1", "https://api.example.com:8443/v1"],
  ["the same host without encryption", "https://api.example.com/v1", "http://api.example.com/v1"],
  ["the default address, by emptying the field", "https://api.example.com/v1", ""],
] as const) {
  test(`a saved key is not carried over to ${name}`, () => withSettings(async (save, userData) => {
    await save(saved, KEY);
    const stored = await readFile(join(userData, "ai-provider", "config.coolto"), "utf8");
    await assert.rejects(save(next), /另一台服务器.*重新输入.*API Key/u);
    assert.deepEqual(live(), { baseUrl: saved, apiKey: KEY, modelId: "model-a" });
    assert.equal(await readFile(join(userData, "ai-provider", "config.coolto"), "utf8"), stored);
    // Entering the key for the new address is all it takes.
    await save(next, "sk-next");
    assert.equal(live().apiKey, "sk-next");
    assert.notEqual(live().baseUrl, saved);
  }));
}

test("edits that stay on the same server keep the saved key", () => withSettings(async (save) => {
  await save("https://api.example.com/v1", KEY);
  for (const baseUrl of [
    "https://api.example.com/v1",
    "https://api.example.com/v1/",
    "https://api.example.com/compatible-mode/v2",
    "https://API.example.com:443/v1",
  ]) {
    await save(baseUrl, undefined, "model-b");
    assert.deepEqual(live(), { baseUrl: baseUrl.replace(/\/$/u, ""), apiKey: KEY, modelId: "model-b" });
  }
}));

test("with no key saved, a local model server can be chosen without entering one", () => withSettings(async (save) => {
  await save("https://api.example.com/v1");
  await save("http://localhost:11434/v1");
  await save("http://192.168.1.20:1234/v1");
  assert.deepEqual(live(), { baseUrl: "http://192.168.1.20:1234/v1", apiKey: "", modelId: "model-a" });
}));

test("changing to a model server on this computer needs no key, and drops the saved one", () => withSettings(async (save) => {
  await save("https://api.example.com/v1", KEY);
  await save("http://localhost:11434/v1", undefined, "qwen3");
  assert.deepEqual(live(), { baseUrl: "http://localhost:11434/v1", apiKey: "", modelId: "qwen3" });
}));

test("a key from the environment is not saved for another address either", () => withSettings(async (save) => {
  process.env.DEEPSEEK_API_KEY = "sk-env";
  try {
    await assert.rejects(save("https://other.example/v1"), /重新输入.*API Key/u);
  } finally { delete process.env.DEEPSEEK_API_KEY; }
}));

test("a save that names no address keeps the saved one", async () => {
  const userData = await mkdtemp(join(tmpdir(), "coolto-ai-origin-"));
  try {
    const store = new ElectronAiProviderStore(userData);
    await store.save({ baseUrl: "https://api.example.com/v1", modelId: "model-a", apiKey: KEY });
    await store.save({ modelId: "model-b" });
    assert.deepEqual(live(), { baseUrl: "https://api.example.com/v1", apiKey: KEY, modelId: "model-b" });
  } finally {
    await rm(userData, { recursive: true, force: true, maxRetries: 5 });
  }
});
