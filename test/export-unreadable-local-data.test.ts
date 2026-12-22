import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// The export swallowed every error of the local database and wrote the file without a single
// experience, JD, resume or application, then reported "exported". That file is a backup to
// the user, who may clear the data next.
const userData = await mkdtemp(join(tmpdir(), "coolto-export-unreadable-"));
const destination = join(userData, "backup.coolto-export.json");
type Bag = Record<string | symbol, unknown>;
const inert = (): unknown => new Proxy(function inert() {}, {
  get: (_target, key) => (key === "then" ? undefined : inert()),
  apply: () => inert(),
  construct: () => inert() as object,
});
const names = ["BrowserWindow", "Menu", "Notification", "Tray", "WebContentsView", "clipboard", "ipcMain",
  "nativeImage", "nativeTheme", "net", "powerMonitor", "protocol", "screen", "session", "shell",
  "systemPreferences", "utilityProcess", "webContents"];
(globalThis as Bag).__cooltoExportElectron = Object.fromEntries([
  ["app", { getPath: () => userData, isPackaged: false, getVersion: () => "0.0.0", on() {}, once() {} }],
  ["dialog", { showSaveDialog: async () => ({ canceled: false, filePath: destination }) }],
  ["safeStorage", {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  }],
  ...names.map((name) => [name, inert()]),
]);
const stubSource = ["app", "dialog", "safeStorage", ...names]
  .map((name) => `exports.${name} = globalThis.__cooltoExportElectron.${name};`).join("\n");
registerHooks({
  resolve: (specifier, context, next) => specifier === "electron"
    ? { url: "coolto-test:electron-export", format: "commonjs", shortCircuit: true }
    : next(specifier, context),
  load: (url, context, next) => url === "coolto-test:electron-export"
    ? { format: "commonjs", source: stubSource, shortCircuit: true }
    : next(url, context),
});

// A computed specifier keeps the main-process graph out of the root tsc program.
const hostPath = "../src/desktop/main/privacy/privacy-host.js";
const { createPrivacyHostWiring } = await import(hostPath) as {
  createPrivacyHostWiring: (...args: unknown[]) => {
    ipc: { exportService: { export(options: Record<string, unknown>): Promise<{ status: string }> } };
  };
};
test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

function exportWith(listEntities: () => unknown[]) {
  const auth = {
    apiBaseUrl: "local://desktop",
    apiClient: { privacy: inert() },
    requireCurrentUser: () => ({ id: "user-1", email: "local@desktop" }),
    requireSyncStore: () => ({ listEntities, hasPendingLocalChanges: () => true }),
  };
  const services = { current: () => undefined };
  return createPrivacyHostWiring(auth, inert(), services, inert()).ipc.exportService.export({
    includeCloudAssets: false, includeConversations: false, includeDrafts: false, includeTasks: false, includeFiles: false,
    passphrase: "export passphrase for a test",
  });
}

test("an export that cannot read the local database says so and writes no file", async () => {
  await assert.rejects(
    exportWith(() => { throw new Error("Unsupported state or unable to authenticate data"); }),
    /导出没有完成.*数据没有被改动/u,
  );
  assert.deepEqual((await readdir(userData)).filter((name) => name.includes("export")), []);
});

test("a readable database, empty or not, is still exported", async () => {
  assert.equal((await exportWith(() => [])).status, "exported");
});
