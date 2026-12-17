import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Opening Settings -> AI 接口 reloads the stored config. One read that fails there (macOS
// Keychain "Deny", a DPAPI hiccup, an antivirus lock on Windows) used to replace the config
// AI calls use with the defaults (api.deepseek.com, no key) for the rest of the session,
// and the page then offered that default address, so a key-less save sent the stored key
// to a host it was never entered for.
let decryptFails = false;
(globalThis as Record<string, unknown>).__cooltoAiLoadStub = {
  app: { getPath: () => tmpdir() },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => {
      if (decryptFails) throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString.");
      return value.toString("utf8");
    },
  },
};
const stubSource = "const stub = globalThis.__cooltoAiLoadStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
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
const { resolveAiProviderConfig, setAiProviderOverride } = await import("../src/ai-provider-runtime.js");

type Handler = (event: unknown, ...args: unknown[]) => unknown;
const OPENAI = { baseUrl: "https://api.openai.com/v1", modelId: "gpt-x", apiKey: "sk-openai" };

function runtime() {
  const { baseUrl, modelId, apiKey } = resolveAiProviderConfig({});
  return { baseUrl, modelId, apiKey };
}

async function withIpc(run: (invoke: (channel: string, ...args: unknown[]) => Promise<unknown>, userData: string) => Promise<void>) {
  const userData = await mkdtemp(join(tmpdir(), "coolto-ai-load-"));
  const handlers = new Map<string, Handler>();
  decryptFails = false;
  registerAiProviderIpc({ handle: (channel: string, handler: Handler) => handlers.set(channel, handler) } as never,
    new ElectronAiProviderStore(userData));
  try {
    await run(async (channel, ...args) => handlers.get(channel)!({}, ...args), userData);
  } finally {
    decryptFails = false;
    await rm(userData, { recursive: true, force: true, maxRetries: 5 });
  }
}

// Runs first, while nothing has been loaded in this process yet.
test("with nothing loaded yet, an unreadable config is reported and the runtime is left alone", async () => {
  const userData = await mkdtemp(join(tmpdir(), "coolto-ai-load-"));
  await mkdir(join(userData, "ai-provider"), { recursive: true });
  await writeFile(join(userData, "ai-provider", "config.coolto"), "ciphertext");
  const sentinel = { baseUrl: "https://sentinel.example/v1", modelId: "m-sentinel", apiKey: "sk-sentinel" };
  setAiProviderOverride(sentinel);
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => { unhandled.push(reason); };
  process.on("unhandledRejection", onUnhandled);
  decryptFails = true;
  try {
    const handlers = new Map<string, Handler>();
    // Registration loads once in the background; that load must not reject unhandled.
    registerAiProviderIpc({ handle: (channel: string, handler: Handler) => handlers.set(channel, handler) } as never,
      new ElectronAiProviderStore(userData));
    await assert.rejects(Promise.resolve().then(() => handlers.get("ai-provider:get")!({})), /API Key/u);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(unhandled, []);
    assert.deepEqual(runtime(), sentinel);
  } finally {
    decryptFails = false;
    process.off("unhandledRejection", onUnhandled);
    setAiProviderOverride(undefined);
    await rm(userData, { recursive: true, force: true, maxRetries: 5 });
  }
});

test("a failed read while opening settings keeps the config AI calls use", () => withIpc(async (invoke) => {
  await invoke("ai-provider:save", OPENAI);
  assert.deepEqual(runtime(), OPENAI);
  decryptFails = true;
  const view = await invoke("ai-provider:get");
  decryptFails = false;
  assert.deepEqual(view, { baseUrl: OPENAI.baseUrl, modelId: OPENAI.modelId, hasApiKey: true });
  assert.deepEqual(runtime(), OPENAI);
}));

test("a key-less save of what the page showed after a failed read keeps the key on its own host", () => withIpc(async (invoke) => {
  await invoke("ai-provider:save", OPENAI);
  decryptFails = true;
  const view = await invoke("ai-provider:get") as { baseUrl: string; modelId: string };
  decryptFails = false;
  // The settings form resubmits the address and model it was shown, with the key field empty.
  await invoke("ai-provider:save", { baseUrl: view.baseUrl, modelId: view.modelId });
  assert.deepEqual(runtime(), OPENAI);
}));

test("a readable config is loaded again after a failed read", () => withIpc(async (invoke) => {
  await invoke("ai-provider:save", OPENAI);
  decryptFails = true;
  await invoke("ai-provider:get");
  decryptFails = false;
  assert.deepEqual(await invoke("ai-provider:get"), { baseUrl: OPENAI.baseUrl, modelId: OPENAI.modelId, hasApiKey: true });
  assert.deepEqual(runtime(), OPENAI);
}));
