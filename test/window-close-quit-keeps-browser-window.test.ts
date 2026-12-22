import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { beforeEach } from "node:test";

import type { BrowserWindow } from "electron";

import type { UserServicesResolver } from "../src/desktop/main/user-services.js";

// app.quit() asks every window to close. One that refuses cancels the quit, but the
// others are closed all the same (checked on Electron 43). The recruiting browser and
// a half-filled application must survive "取消" in the unsaved-draft prompt.
class FakeApp extends EventEmitter {
  public readonly windows: FakeWindow[] = [];
  public exited = false;
  public getPath(): string { return join(tmpdir(), "coolto-quit-keeps-browser-missing"); }
  public quit(): void {
    if (this.exited) return;
    let prevented = false;
    this.emit("before-quit", { preventDefault: () => { prevented = true; } });
    if (prevented) return;
    const refused = this.windows.filter((window) => !window.attemptClose());
    this.exited = refused.length === 0;
  }
}

class FakeWindow extends EventEmitter {
  public destroyed = false;
  public readonly webContents = Object.assign(new EventEmitter(), {
    send: () => undefined, isDestroyed: () => this.destroyed,
  });
  public attemptClose(): boolean {
    if (this.destroyed) return true;
    let prevented = false;
    this.emit("close", { preventDefault: () => { prevented = true; } });
    if (prevented) return false;
    this.destroyed = true;
    this.emit("closed");
    return true;
  }
  public show(): void {}
  public hide(): void {}
  public isFullScreen(): boolean { return false; }
  public isDestroyed(): boolean { return this.destroyed; }
  public setAlwaysOnTop(): void {}
}

class FakeTray {
  public setToolTip(): void {}
  public setContextMenu(): void {}
  public on(): void {}
  public destroy(): void {}
}

const fakeApp = new FakeApp();
fakeApp.setMaxListeners(0);
const openDialogs: Array<(response: number) => void> = [];
(globalThis as Record<string, unknown>).__cooltoQuitBrowserStub = {
  app: fakeApp,
  dialog: {
    showMessageBox: () => new Promise((resolve) => { openDialogs.push((response) => resolve({ response })); }),
  },
  Menu: { buildFromTemplate: (template: unknown) => template },
  Tray: FakeTray,
  nativeImage: { createFromBuffer: () => ({ addRepresentation: () => {} }) },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(["app", "dialog", "Menu", "Tray", "nativeImage"]
  .map((name) => `export const ${name} = globalThis.__cooltoQuitBrowserStub.${name};`).join("\n"))}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { WindowCloseGuard } = await import("../src/desktop/main/window-close-guard.js");
const { attachDesktopWindowShell } = await import("../src/desktop/main/desktop-window-shell.js");
const { registerQuitFlush, resetQuitFlush } = await import("../src/desktop/main/quit-flush.js");
registerQuitFlush({ flushPending: async () => undefined } as unknown as UserServicesResolver);

async function settle(): Promise<void> {
  for (let index = 0; index < 20; index += 1) await new Promise<void>((resolve) => setImmediate(resolve));
}

beforeEach(() => {
  fakeApp.windows.length = 0;
  fakeApp.exited = false;
  openDialogs.length = 0;
  resetQuitFlush();
});

function open() {
  const main = new FakeWindow();
  const shell = attachDesktopWindowShell(main as unknown as BrowserWindow);
  const guard = new WindowCloseGuard(
    main as unknown as BrowserWindow, () => !shell.isQuitting(), () => shell.cancelQuit(),
  );
  const browser = new FakeWindow();
  fakeApp.windows.push(main, browser);
  return { main, shell, guard, browser };
}

test("cancelling the unsaved-draft prompt of a quit keeps the recruiting browser open", async () => {
  const { main, shell, guard, browser } = open();
  guard.report("dirty");
  fakeApp.quit();
  await settle();
  assert.equal(openDialogs.length, 1);
  assert.equal(browser.destroyed, false, "nothing closes while the user is deciding");
  openDialogs.shift()!(2);
  await settle();
  assert.equal(browser.destroyed, false);
  assert.equal(main.destroyed, false);
  assert.equal(shell.isQuitting(), false);
});

test("quitting again behind the open prompt asks once and closes nothing", async () => {
  const { guard, browser } = open();
  guard.report("dirty");
  fakeApp.quit();
  await settle();
  fakeApp.quit();
  await settle();
  assert.equal(openDialogs.length, 1);
  assert.equal(browser.destroyed, false);
  openDialogs.shift()!(1);
  await settle();
  assert.equal(fakeApp.exited, true);
  assert.equal(browser.destroyed, true);
});

test("a quit without unsaved edits closes everything without asking", async () => {
  const { guard, browser } = open();
  guard.report("saved");
  fakeApp.quit();
  await settle();
  assert.equal(openDialogs.length, 0);
  assert.equal(browser.destroyed, true);
  assert.equal(fakeApp.exited, true);
});
