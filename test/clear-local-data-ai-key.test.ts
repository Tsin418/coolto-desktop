import assert from "node:assert/strict";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// "清除本机数据" promises that local login/credential state is deleted. The user's own AI
// API key (userData/ai-provider/config.coolto) survived a "cleared" result and stayed loaded
// in memory, so the next person at the machine kept using it.
const userData = await mkdtemp(join(tmpdir(), "coolto-clear-ai-key-"));
type Bag = Record<string | symbol, unknown>;
const inert = (): unknown => new Proxy(function inert() {}, {
  get: (_target, key) => (key === "then" ? undefined : inert()),
  apply: () => inert(),
  construct: () => inert() as object,
});
let onDecrypt: (() => void) | undefined;
let lockedOnce: Error | undefined;
const fakeSession = () => ({
  setPermissionCheckHandler() {}, setPermissionRequestHandler() {},
  clearStorageData: async () => {}, clearCache: async () => {}, clearAuthCache: async () => {},
});
const names = ["BrowserWindow", "Menu", "Notification", "Tray", "WebContentsView", "clipboard", "dialog",
  "ipcMain", "nativeImage", "nativeTheme", "net", "powerMonitor", "protocol", "screen",
  "shell", "systemPreferences", "utilityProcess", "webContents"];
(globalThis as Bag).__cooltoClearAiKeyElectron = Object.fromEntries([
  ["app", { getPath: () => { const failure = lockedOnce; lockedOnce = undefined; if (failure) throw failure; return userData; }, isPackaged: false, getVersion: () => "0.0.0", on() {}, once() {} }],
  ["session", { fromPartition: () => fakeSession() }],
  ["safeStorage", {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => { onDecrypt?.(); return value.toString("utf8"); },
  }],
  ...names.map((name) => [name, inert()]),
]);
const stubSource = ["app", "session", "safeStorage", ...names]
  .map((name) => `exports.${name} = globalThis.__cooltoClearAiKeyElectron.${name};`).join("\n");
registerHooks({
  resolve: (specifier, context, next) => specifier === "electron"
    ? { url: "coolto-test:electron-ai-key", format: "commonjs", shortCircuit: true }
    : next(specifier, context),
  load: (url, context, next) => url === "coolto-test:electron-ai-key"
    ? { format: "commonjs", source: stubSource, shortCircuit: true }
    : next(url, context),
});
for (const name of ["LLM_API_KEY", "OPENAI_API_KEY", "DEEPSEEK_API_KEY", "LLM_BASE_URL", "OPENAI_BASE_URL", "LLM_MODEL", "COOLTO_MODEL"]) {
  delete process.env[name];
}

// Computed specifiers keep the main-process graph out of the root tsc program.
const hostPath = "../src/desktop/main/privacy/privacy-host.js";
const storePath = "../src/desktop/main/ai-provider-store.js";
const { createPrivacyHostWiring } = await import(hostPath) as { createPrivacyHostWiring: (...args: unknown[]) => { clearLocal: unknown } };
const { ElectronAiProviderStore, clearStoredAiProvider } = await import(storePath) as {
  clearStoredAiProvider: (userData: string) => Promise<void>;
  ElectronAiProviderStore: new (userData: string) => {
    save(input: Record<string, string>): Promise<unknown>;
    load(): Promise<{ apiKey: string }>;
    publicView(): Promise<{ hasApiKey: boolean }>;
  };
};
const { createLocalClearOperations } = await import("../src/desktop/main/clear-local-data.js");
const { executeLocalClear } = await import("../src/desktop/main/privacy/local-clear-service.js");
const { resolveAiProviderConfig } = await import("../src/ai-provider-runtime.js");

const keyDirectory = join(userData, "ai-provider");
const exists = (path: string) => stat(path).then(() => true, () => false);
test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

async function clearWith(beforeCredentials: () => void = () => undefined) {
  const user = { id: "user-1", email: "local@desktop" };
  const workspace = {
    apiBaseUrl: "local://desktop",
    requireOwner: () => user,
    destroyStore: async () => {},
    close: () => {},
  };
  const services = { current: () => undefined, quiesce: async () => {}, clear: async () => {} };
  const wiring = createPrivacyHostWiring(workspace, { webContents: { session: fakeSession() } }, services, { close() {} });
  const clearLocal = { ...wiring.clearLocal as object, clearRendererStorage: async () => beforeCredentials() };
  return executeLocalClear(createLocalClearOperations(clearLocal as never, user.id));
}

async function saveKey() {
  const store = new ElectronAiProviderStore(userData);
  await store.save({ baseUrl: "https://api.openai.com/v1", modelId: "gpt-x", apiKey: "sk-real" });
  // An interrupted save leaves an encrypted temporary copy next to the config.
  await writeFile(join(keyDirectory, "config.coolto.0000.tmp"), "{\"apiKey\":\"sk-real\"}");
  assert.equal(resolveAiProviderConfig({}).apiKey, "sk-real");
  return store;
}

test("a full local clear deletes the stored AI API key and forgets it in memory", async () => {
  const store = await saveKey();
  const result = await clearWith();
  assert.equal(result.status, "cleared");
  assert.equal(await exists(join(keyDirectory, "config.coolto")), false);
  assert.equal(await exists(keyDirectory), false, "an interrupted-save copy of the key survived");
  const runtime = resolveAiProviderConfig({});
  assert.equal(runtime.apiKey, "");
  assert.equal(runtime.baseUrl, "https://api.deepseek.com");
  assert.deepEqual(await store.publicView().then((view) => view.hasApiKey), false);
});

test("the key is cleared even when an old sign-in file cannot be, and the failure is reported", async () => {
  await saveKey();
  const locked = Object.assign(new Error("locked"), { code: "EBUSY" });
  const result = await clearWith(() => { lockedOnce = locked; });
  assert.equal(result.status, "partial_failure");
  assert.deepEqual(result.failed, [{ scope: "credentials", code: "EBUSY" }]);
  assert.equal(await exists(keyDirectory), false);
  assert.equal(resolveAiProviderConfig({}).apiKey, "");
});

test("a settings read that was in flight during the clear does not bring the key back", async () => {
  const store = await saveKey();
  let clearing: Promise<void> | undefined;
  // The clear starts after the file was read but before that read is applied.
  onDecrypt = () => { onDecrypt = undefined; clearing = clearStoredAiProvider(userData); };
  try {
    await store.load();
    await clearing;
  } finally {
    onDecrypt = undefined;
  }
  assert.equal(resolveAiProviderConfig({}).apiKey, "");
  assert.equal(await exists(keyDirectory), false);
});
