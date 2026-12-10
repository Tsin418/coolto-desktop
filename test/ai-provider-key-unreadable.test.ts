import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Keychain denial on macOS or a DPAPI master-key change on Windows makes a stored
// key undecryptable for a while; it must survive a save that does not replace it.
let decryptFails = false;
let decryptCalls = 0;
let failOnCall = 0;
(globalThis as Record<string, unknown>).__cooltoAiProviderStub = {
  app: { getPath: () => tmpdir() },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => {
      decryptCalls += 1;
      if (decryptFails || decryptCalls === failOnCall) {
        throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString.");
      }
      return value.toString("utf8");
    },
  },
};
const stubSource = "const stub = globalThis.__cooltoAiProviderStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

for (const name of ["LLM_API_KEY", "OPENAI_API_KEY", "DEEPSEEK_API_KEY", "LLM_BASE_URL", "OPENAI_BASE_URL", "LLM_MODEL", "COOLTO_MODEL"]) {
  delete process.env[name];
}
const { ElectronAiProviderStore } = await import("../src/desktop/main/ai-provider-store.js");
const BASE_URL = "https://api.example.com/v1";

async function withStore(run: (store: InstanceType<typeof ElectronAiProviderStore>) => Promise<void>) {
  const userData = await mkdtemp(join(tmpdir(), "coolto-ai-provider-"));
  decryptFails = false;
  try { await run(new ElectronAiProviderStore(userData)); } finally {
    decryptFails = false;
    await rm(userData, { recursive: true, force: true, maxRetries: 5 });
  }
}

test("a model-only save does not erase a key that cannot be decrypted right now", () => withStore(async (store) => {
  await store.save({ baseUrl: BASE_URL, modelId: "model-a", apiKey: "sk-real" });
  decryptFails = true;
  await assert.rejects(store.save({ baseUrl: BASE_URL, modelId: "model-b" }), /API Key/u);
  decryptFails = false;
  const config = await store.load();
  assert.equal(config.apiKey, "sk-real");
  assert.equal(config.modelId, "model-a");
}));

test("a save reads the stored key once, so a failure between two reads cannot wipe it", () => withStore(async (store) => {
  await store.save({ baseUrl: BASE_URL, modelId: "model-a", apiKey: "sk-real" });
  decryptCalls = 0;
  failOnCall = 2;
  try { await store.save({ baseUrl: BASE_URL, modelId: "model-b" }); } finally { failOnCall = 0; }
  const config = await store.load();
  assert.equal(config.apiKey, "sk-real");
  assert.equal(config.modelId, "model-b");
}));

test("re-entering the key replaces an undecryptable one", () => withStore(async (store) => {
  await store.save({ baseUrl: BASE_URL, modelId: "model-a", apiKey: "sk-real" });
  decryptFails = true;
  await store.save({ baseUrl: BASE_URL, modelId: "model-b", apiKey: "sk-new" });
  decryptFails = false;
  const config = await store.load();
  assert.equal(config.apiKey, "sk-new");
  assert.equal(config.modelId, "model-b");
}));

test("a first save without a key still works", () => withStore(async (store) => {
  await store.save({ baseUrl: BASE_URL, modelId: "model-a" });
  assert.equal((await store.load()).modelId, "model-a");
}));
