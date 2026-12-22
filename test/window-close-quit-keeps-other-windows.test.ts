import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, beforeEach } from "node:test";

import type { BrowserWindow } from "electron";

import type { UserServicesResolver } from "../src/desktop/main/user-services.js";

// Electron closes window after window when it quits, and one that refuses stops only the rest.
// Whoever is asked about unsaved input and stays must still find the browser window and its tabs.
const userData = await mkdtemp(join(tmpdir(), "coolto-quit-windows-"));
after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));
const windows: string[] = [];
let exited = false;
const app = Object.assign(new EventEmitter(), {
  getPath: () => userData,
  quit: () => {
    let prevented = false;
    app.emit("before-quit", { preventDefault: () => { prevented = true; } });
    if (prevented) return;
    windows.length = 0;
    exited = true;
  },
});
app.setMaxListeners(0);
class FakeTray {
  public setToolTip(): void {}
  public setContextMenu(): void {}
  public on(): void {}
  public destroy(): void {}
  public isDestroyed(): boolean { return false; }
}
(globalThis as Record<string, unknown>).__quitWindowsStub = {
  app, Tray: FakeTray, dialog: {}, Menu: { buildFromTemplate: (value: unknown) => value },
  nativeImage: { createFromBuffer: () => ({ addRepresentation: () => {} }) },
};
const stub = ["app", "dialog", "Menu", "Tray", "nativeImage"]
  .map((name) => `export const ${name} = globalThis.__quitWindowsStub.${name};`).join("\n");
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: "data:text/javascript,${encodeURIComponent(stub)}", shortCircuit: true };
  return next(specifier, context);
}`)}`);
const { WindowCloseGuard } = await import("../src/desktop/main/window-close-guard.js");
const { attachDesktopWindowShell } = await import("../src/desktop/main/desktop-window-shell.js");
const { registerQuitFlush, resetQuitFlush } = await import("../src/desktop/main/quit-flush.js");
registerQuitFlush({ flushPending: async () => undefined } as unknown as UserServicesResolver);

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
let unsaved: () => Promise<boolean> = async () => false;
function open() {
  const sent: string[] = [];
  const window = Object.assign(new EventEmitter(), {
    webContents: Object.assign(new EventEmitter(), {
      send: (channel: string) => { sent.push(channel); }, isDestroyed: () => false,
      executeJavaScript: () => unsaved(),
    }),
    show() {}, hide() {}, isDestroyed: () => false, isFullScreen: () => false, setAlwaysOnTop() {},
  }) as unknown as BrowserWindow;
  const shell = attachDesktopWindowShell(window);
  const guard = new WindowCloseGuard(window, () => !shell.isQuitting(), () => shell.cancelQuit(), () => app.quit(), shell);
  windows.splice(0, windows.length, "main", "browser");
  exited = false;
  return { window, shell, guard, sent };
}
beforeEach(() => { resetQuitFlush(); unsaved = async () => false; });

test("a quit that the page holds back closes no window, and can be repeated", async () => {
  const { shell, guard, sent } = open();
  unsaved = async () => true;
  app.quit();
  await settle();
  assert.deepEqual([exited, windows, sent], [false, ["main", "browser"], ["window:quit-blocked"]]);
  assert.equal(shell.isQuitting(), false, "the X hides again");
  app.quit();
  await settle();
  assert.equal(sent.length, 2, "asked again, not remembered");
  unsaved = async () => false;
  guard.quit();
  await settle();
  assert.equal(exited, true);
});

test("a page without unsaved input, or one that fails to answer, does not hold a quit", async () => {
  open();
  app.quit();
  await settle();
  assert.equal(exited, true);
  open();
  resetQuitFlush();
  unsaved = async () => { throw new Error("Render frame was disposed"); };
  app.quit();
  await settle();
  assert.equal(exited, true);
});

test("a crashed page is not asked", async () => {
  const { window } = open();
  let asked = 0;
  unsaved = async () => { asked += 1; return true; };
  window.webContents.emit("render-process-gone", {} as never, {} as never);
  app.quit();
  await settle();
  assert.deepEqual([exited, asked], [true, 0]);
});
