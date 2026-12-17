import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// "清除本机数据" promises to delete the in-app browser's state. Session.clearStorageData()
// leaves the HTTP disk cache (Partitions/browser-<scope>/Cache, pages of webmail, job
// portals, application forms) and the HTTP auth cache, and the anonymous partition the
// browser uses before a scope is set was never cleared at all.
const userData = await mkdtemp(join(tmpdir(), "coolto-clear-browser-"));
type Bag = Record<string | symbol, unknown>;
const inert = (): unknown => new Proxy(function inert() {}, {
  get: (_target, key) => (key === "then" ? undefined : inert()),
  apply: () => inert(),
  construct: () => inert() as object,
});
const calls: string[] = [];
const failing = new Set<string>();
const sessions = new Map<string, unknown>();
function fakeSession(partition: string): unknown {
  const existing = sessions.get(partition);
  if (existing) return existing;
  const record = (name: string) => async () => {
    calls.push(`${name}:${partition}`);
    if (failing.has(`${name}:${partition}`)) throw Object.assign(new Error("locked"), { code: "EBUSY" });
  };
  const created = {
    setPermissionCheckHandler() {},
    setPermissionRequestHandler() {},
    clearStorageData: record("clearStorageData"),
    clearCache: record("clearCache"),
    clearAuthCache: record("clearAuthCache"),
  };
  sessions.set(partition, created);
  return created;
}
const names = ["BrowserWindow", "Menu", "Notification", "Tray", "WebContentsView", "clipboard", "dialog",
  "ipcMain", "nativeImage", "nativeTheme", "net", "powerMonitor", "protocol", "safeStorage", "screen",
  "shell", "systemPreferences", "utilityProcess", "webContents"];
(globalThis as Bag).__cooltoClearBrowserElectron = Object.fromEntries([
  ["app", { getPath: () => userData, isPackaged: false, getVersion: () => "0.0.0", on() {}, once() {} }],
  ["session", { fromPartition: (partition: string) => fakeSession(partition) }],
  ...names.map((name) => [name, inert()]),
]);
const stubSource = ["app", "session", ...names]
  .map((name) => `exports.${name} = globalThis.__cooltoClearBrowserElectron.${name};`).join("\n");
registerHooks({
  resolve: (specifier, context, next) => specifier === "electron"
    ? { url: "coolto-test:electron-browser", format: "commonjs", shortCircuit: true }
    : next(specifier, context),
  load: (url, context, next) => url === "coolto-test:electron-browser"
    ? { format: "commonjs", source: stubSource, shortCircuit: true }
    : next(url, context),
});

// Computed specifiers keep the main-process graph out of the root tsc program.
const hostPath = "../src/desktop/main/privacy/privacy-host.js";
const sessionPath = "../src/desktop/main/browser/browser-session.js";
const { createPrivacyHostWiring } = await import(hostPath) as {
  createPrivacyHostWiring: (...args: unknown[]) => { clearLocal: { clearBrowser(scope?: unknown): Promise<void> } };
};
const { getBrowserSessionForScope } = await import(sessionPath) as {
  getBrowserSessionForScope: (apiBaseUrl: string, ownerId: string) => { partition?: string };
};

const ANONYMOUS = "persist:browser-anonymous";
const SCOPE = { apiBaseUrl: "local://desktop", ownerId: "user-1", scopeDigest: "x" };
test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

function wiring() {
  calls.length = 0;
  failing.clear();
  let closed = 0;
  const auth = {
    apiBaseUrl: "local://desktop",
    apiClient: { privacy: inert() },
    privacy: inert(),
    requireCurrentUser: () => ({ id: "user-1", email: "local@desktop" }),
  };
  const host = createPrivacyHostWiring(auth, inert(), inert(), { close: () => { closed += 1; } });
  return { clearBrowser: host.clearLocal.clearBrowser, closed: () => closed };
}

function scopedPartition(): string {
  getBrowserSessionForScope(SCOPE.apiBaseUrl, SCOPE.ownerId);
  const partition = [...sessions.keys()].find((name) => name !== ANONYMOUS);
  assert.ok(partition);
  assert.ok(partition.startsWith("persist:browser-"));
  return partition;
}

function clearedEverything(partition: string): string[] {
  return ["clearStorageData", "clearCache", "clearAuthCache"].map((name) => `${name}:${partition}`);
}

test("clearing the browser clears storage, HTTP cache and auth cache of the account and anonymous partitions", async () => {
  const run = wiring();
  await run.clearBrowser(SCOPE);
  assert.equal(run.closed(), 1);
  const scoped = scopedPartition();
  for (const call of [...clearedEverything(scoped), ...clearedEverything(ANONYMOUS)]) {
    assert.ok(calls.includes(call), `${call} missing from ${calls.join(", ")}`);
  }
});

test("clearing without an account still clears the anonymous partition's HTTP cache", async () => {
  const run = wiring();
  await run.clearBrowser(undefined);
  for (const call of clearedEverything(ANONYMOUS)) assert.ok(calls.includes(call), calls.join(", "));
});

test("one partition that fails to clear does not keep the others, and the step reports it", async () => {
  const run = wiring();
  const scoped = scopedPartition();
  failing.add(`clearCache:${scoped}`);
  await assert.rejects(run.clearBrowser(SCOPE), (error: unknown) => (error as { code?: string }).code === "EBUSY");
  for (const call of [...clearedEverything(scoped), ...clearedEverything(ANONYMOUS)]) {
    assert.ok(calls.includes(call), `${call} missing from ${calls.join(", ")}`);
  }
});
