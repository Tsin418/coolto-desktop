import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Several services can stay connected; one is in use. Before, choosing another one threw the first key away.
(globalThis as Record<string, unknown>).__cooltoSavedStub = {
  app: { getPath: () => tmpdir() },
  safeStorage: { isEncryptionAvailable: () => true, encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8") },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(
  "const stub = globalThis.__cooltoSavedStub; export const app = stub.app; export const safeStorage = stub.safeStorage;")}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);
for (const name of ["LLM_API_KEY", "OPENAI_API_KEY", "DEEPSEEK_API_KEY", "LLM_BASE_URL", "OPENAI_BASE_URL", "LLM_MODEL", "COOLTO_MODEL"]) delete process.env[name];
const { registerAiProviderIpc } = await import("../src/desktop/main/ai-provider-ipc.js");
const { clearStoredAiProvider, ElectronAiProviderStore } = await import("../src/desktop/main/ai-provider-store.js");
const { resolveAiProviderConfig } = await import("../src/ai-provider-runtime.js");

const DEEPSEEK = "https://api.deepseek.com";
const KIMI = "https://api.moonshot.cn/v1";
type View = { baseUrl: string; modelId: string; hasApiKey: boolean; others?: View[] };
type Call = (name: string, input?: unknown) => Promise<View>;

async function withSettings(run: (call: Call, userData: string) => Promise<void>, stored?: unknown): Promise<void> {
  const userData = await mkdtemp(join(tmpdir(), "coolto-ai-saved-"));
  if (stored) {
    await mkdir(join(userData, "ai-provider"));
    await writeFile(join(userData, "ai-provider", "config.coolto"), JSON.stringify(stored));
  }
  const handlers = new Map<string, (event: unknown, input: unknown) => Promise<View>>();
  registerAiProviderIpc({ handle: (channel: string, handler: never) => handlers.set(channel, handler) } as never,
    new ElectronAiProviderStore(userData));
  try {
    await run(async (name, input) => handlers.get(`ai-provider:${name}`)!({}, input), userData);
  } finally {
    await clearStoredAiProvider(userData);
    await rm(userData, { recursive: true, force: true, maxRetries: 5 });
  }
}
const live = () => { const { baseUrl, apiKey, modelId } = resolveAiProviderConfig({}); return [baseUrl, apiKey, modelId]; };

test("a second service leaves the first one connected, and switching back needs no key", () => withSettings(async (call) => {
  await call("save", { baseUrl: DEEPSEEK, modelId: "deepseek-flash", apiKey: "sk-first" });
  const second = await call("save", { baseUrl: KIMI, modelId: "kimi-k3", apiKey: "sk-second" });
  assert.deepEqual(second, { baseUrl: KIMI, modelId: "kimi-k3", hasApiKey: true,
    others: [{ baseUrl: DEEPSEEK, modelId: "deepseek-flash", hasApiKey: true }] });
  assert.deepEqual(live(), [KIMI, "sk-second", "kimi-k3"]);
  assert.doesNotMatch(JSON.stringify(second), /sk-/u, "the window never gets a key");

  const back = await call("use", DEEPSEEK);
  assert.deepEqual(live(), [DEEPSEEK, "sk-first", "deepseek-flash"]);
  assert.deepEqual(back.others?.map((item) => item.baseUrl), [KIMI]);
  assert.deepEqual(await call("get"), back, "the same after reading it again");
}));

test("a saved service can be changed or asked for its models without entering its key", () => withSettings(async (call) => {
  await call("save", { baseUrl: DEEPSEEK, modelId: "deepseek-flash", apiKey: "sk-first" });
  await call("save", { baseUrl: KIMI, modelId: "kimi-k3", apiKey: "sk-second" });
  await call("save", { baseUrl: DEEPSEEK, modelId: "deepseek-pro" });
  assert.deepEqual(live(), [DEEPSEEK, "sk-first", "deepseek-pro"]);
  await assert.rejects(call("save", { baseUrl: "https://other.example/v1", modelId: "m" }), /另一台服务器/u);
}));

test("the file of an earlier version is read as the one service it holds", () => withSettings(async (call, userData) => {
  assert.deepEqual(await call("get"), { baseUrl: KIMI, modelId: "kimi-k2", hasApiKey: true });
  await call("save", { baseUrl: DEEPSEEK, modelId: "", apiKey: "sk-new" });
  await call("use", KIMI);
  assert.deepEqual(live(), [KIMI, "sk-old", "kimi-k2"]);
  // An earlier version that opens this file finds the service in use where it always was.
  const file = JSON.parse(await readFile(join(userData, "ai-provider", "config.coolto"), "utf8")) as Record<string, unknown>;
  assert.deepEqual([file.baseUrl, file.apiKey, file.modelId], [KIMI, "sk-old", "kimi-k2"]);
}, { baseUrl: KIMI, modelId: "kimi-k2", apiKey: "sk-old" }));

test("removing a service forgets its key, and no other service takes over by itself", () => withSettings(async (call, userData) => {
  await call("save", { baseUrl: DEEPSEEK, modelId: "deepseek-flash", apiKey: "sk-first" });
  await call("save", { baseUrl: KIMI, modelId: "kimi-k3", apiKey: "sk-second" });
  const left = await call("forget", KIMI);
  assert.equal(left.hasApiKey, false);
  assert.deepEqual(left, { baseUrl: DEEPSEEK, modelId: "deepseek-flash", hasApiKey: false,
    others: [{ baseUrl: DEEPSEEK, modelId: "deepseek-flash", hasApiKey: true }] }, "the other one is still there to choose");
  assert.doesNotMatch(await readFile(join(userData, "ai-provider", "config.coolto"), "utf8"), /sk-second/u);
  await assert.rejects(call("use", KIMI), /没有找到/u);
  await call("save", { baseUrl: DEEPSEEK, modelId: "deepseek-pro" });
  assert.deepEqual(live(), [DEEPSEEK, "sk-first", "deepseek-pro"], "and its key was not lost");
}));

test("clearing the data on this computer removes every saved service", () => withSettings(async (call, userData) => {
  await call("save", { baseUrl: DEEPSEEK, modelId: "deepseek-flash", apiKey: "sk-first" });
  await call("save", { baseUrl: KIMI, modelId: "kimi-k3", apiKey: "sk-second" });
  await clearStoredAiProvider(userData);
  await assert.rejects(access(join(userData, "ai-provider")));
  assert.deepEqual(live().slice(1, 2), [""]);
  assert.equal((await call("get")).others, undefined);
}));
