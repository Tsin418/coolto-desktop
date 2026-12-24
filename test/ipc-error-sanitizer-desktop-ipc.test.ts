import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Electron forwards a failing ipcMain.handle listener to the renderer as
// `error.toString()`; Node fs errors embed the absolute path of the file. Every
// handler wired by registerDesktopIpc must reach the renderer with file names only.
const userData = await mkdtemp(join(tmpdir(), "coolto-ipc-errors-"));
let alwaysOnTopFailure: unknown;
type Bag = Record<string | symbol, unknown>;
const inert = (): unknown => new Proxy(function inert() {}, {
  get: (_target, key) => (key === "then" ? undefined : inert()),
  apply: () => inert(),
  construct: () => inert() as object,
});
const withInertRest = (known: Bag): unknown => new Proxy(known, {
  get: (target, key) => (key in target ? target[key] : inert()),
});
const electronNames = [
  "BrowserWindow", "Menu", "Notification", "Tray", "WebContentsView", "autoUpdater", "clipboard",
  "dialog", "ipcMain", "nativeImage", "nativeTheme", "net", "powerMonitor", "protocol", "safeStorage",
  "screen", "session", "shell", "systemPreferences", "utilityProcess", "webContents",
];
(globalThis as Bag).__cooltoIpcErrorElectron = Object.fromEntries([
  ["app", withInertRest({
    getPath: () => userData, getVersion: () => "0.0.0-test", getName: () => "Coolto",
    isPackaged: false, whenReady: () => Promise.resolve(), on() {}, once() {}, quit() {},
  })],
  ...electronNames.map((name) => [name, inert()]),
]);
// electron-updater require()s electron from CommonJS, so the stub uses the
// synchronous hooks that cover both import and require.
const stubSource = ["app", ...electronNames]
  .map((name) => `exports.${name} = globalThis.__cooltoIpcErrorElectron.${name};`).join("\n");
registerHooks({
  resolve: (specifier, context, next) => specifier === "electron"
    ? { url: "coolto-test:electron", format: "commonjs", shortCircuit: true }
    : next(specifier, context),
  load: (url, context, next) => url === "coolto-test:electron"
    ? { format: "commonjs", source: stubSource, shortCircuit: true }
    : next(url, context),
});

// A computed specifier keeps the main-process graph out of the root tsc program
// (which excludes src/desktop); this test checks the runtime wiring.
const ipcModulePath = "../src/desktop/main/ipc.js";
const { registerDesktopIpc } = await import(ipcModulePath) as {
  registerDesktopIpc: (...args: unknown[]) => void;
};
const { desktopErrorMessage } = await import("../src/desktop/renderer/src/chat/desktop-error-message.js");

type Handler = (event: unknown, ...args: unknown[]) => unknown;
const handlers = new Map<string, Handler>();
const fakeIpcMain = {
  handle(channel: string, handler: Handler) {
    if (handlers.has(channel)) throw new Error(`Attempted to register a second handler for '${channel}'`);
    handlers.set(channel, handler);
  },
  handleOnce(channel: string, handler: Handler) { this.handle(channel, handler); },
  removeHandler(channel: string) { handlers.delete(channel); },
  on() {}, once() {}, removeAllListeners() {}, removeListener() {},
};
/** What ipcRenderer.invoke rejects with: Electron sends only `error.toString()` across. */
async function invoke(channel: string, ...args: unknown[]) {
  try {
    return { value: await handlers.get(channel)!({ sender: {} }, ...args) };
  } catch (error: unknown) {
    const rendererError = new Error(`Error invoking remote method '${channel}': ${String(error)}`);
    return { thrown: error, rendererError };
  }
}
const window = Object.assign(new EventEmitter(), {
  isDestroyed: () => false, isMinimized: () => false, restore() {}, show() {}, focus() {},
  setAlwaysOnTop() { if (alwaysOnTopFailure) throw alwaysOnTopFailure; },
  webContents: Object.assign(new EventEmitter(), {
    id: 1, send() {}, isDestroyed: () => false,
    session: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} },
  }),
});
function register(): void {
  // DesktopAuthService loads `.env` from the working directory; keep the repo's out of the test.
  const cwd = process.cwd();
  process.chdir(userData);
  try {
    registerDesktopIpc(fakeIpcMain, window, inert(), inert(), inert(), inert(), inert());
  } finally {
    process.chdir(cwd);
  }
}
register();

function nodeSystemError(code: string, errno: number, text: string, syscall: string, path: string, dest?: string) {
  const target = dest ? `'${path}' -> '${dest}'` : `'${path}'`;
  return Object.assign(new Error(`${code}: ${text}, ${syscall} ${target}`), {
    code, errno, syscall, path, ...(dest ? { dest } : {}),
  });
}
const ABSOLUTE_PATH = /[A-Za-z]:[\\/]|\\\\|\/(?:Users|home|private|var|tmp)\//u;

test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

test("a real fs failure in a desktop IPC handler reaches the renderer with only the file name", async () => {
  await mkdir(join(userData, "desktop-shell.json"));
  try {
    const result = await invoke("window:set-always-on-top", true);
    assert.ok(result.rendererError, "the save must fail while the prefs file is a directory");
    assert.equal((result.thrown as { code?: string }).code, "EISDIR");
    assert.doesNotMatch(result.rendererError.message, ABSOLUTE_PATH);
    assert.ok(!result.rendererError.message.includes(userData));
    assert.match(desktopErrorMessage(result.rendererError), /^EISDIR: .*'desktop-shell\.json'$/u);
  } finally {
    await rm(join(userData, "desktop-shell.json"), { recursive: true, force: true });
  }
});

test("an EBUSY error with a Windows path keeps its code and shows only the file name", async () => {
  alwaysOnTopFailure = nodeSystemError("EBUSY", -4082, "resource busy or locked", "open",
    "C:\\Users\\Alice Smith\\Documents\\Alice-Resume-2026.pdf");
  try {
    const result = await invoke("window:set-always-on-top", true);
    const thrown = result.thrown as Error & Record<string, unknown>;
    assert.equal(thrown.code, "EBUSY");
    assert.equal(thrown.errno, -4082);
    assert.equal(thrown.syscall, "open");
    assert.equal(thrown.path, undefined);
    assert.equal(result.rendererError?.message,
      "Error invoking remote method 'window:set-always-on-top': Error: EBUSY: resource busy or locked, open 'Alice-Resume-2026.pdf'");
    assert.equal(desktopErrorMessage(result.rendererError),
      "EBUSY: resource busy or locked, open 'Alice-Resume-2026.pdf'");
  } finally {
    alwaysOnTopFailure = undefined;
  }
});

test("an EPERM rename with POSIX paths keeps its code and shows only the file names", async () => {
  const dir = "/Users/alice/Library/Application Support/Coolto/conversations/scope";
  alwaysOnTopFailure = nodeSystemError("EPERM", -1, "operation not permitted", "rename",
    `${dir}/abc.coolto.tmp`, `${dir}/abc.coolto`);
  try {
    const result = await invoke("window:set-always-on-top", false);
    assert.equal((result.thrown as { code?: string }).code, "EPERM");
    assert.equal(desktopErrorMessage(result.rendererError),
      "EPERM: operation not permitted, rename 'abc.coolto.tmp' -> 'abc.coolto'");
  } finally {
    alwaysOnTopFailure = undefined;
  }
});

test("a localized message without a path reaches the renderer unchanged", async () => {
  const invalid = await invoke("window:set-always-on-top", "yes");
  assert.equal(desktopErrorMessage(invalid.rendererError), "窗口置顶状态无效");
  const localized = Object.assign(new Error("简历文件正在被其他程序占用，请关闭后重试。"), { code: "EBUSY" });
  alwaysOnTopFailure = localized;
  try {
    const result = await invoke("window:set-always-on-top", true);
    assert.equal(result.thrown, localized, "an error without a path is rethrown as-is");
    assert.equal(desktopErrorMessage(result.rendererError), "简历文件正在被其他程序占用，请关闭后重试。");
  } finally {
    alwaysOnTopFailure = undefined;
  }
});

test("registering again on the same ipcMain still replaces handlers instead of duplicating them", () => {
  const before = handlers.size;
  assert.ok(before > 100, "registerDesktopIpc wires the desktop channels");
  register();
  assert.equal(handlers.size, before);
});
