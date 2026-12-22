import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, before, beforeEach, mock } from "node:test";

import type { BrowserWindow } from "electron";

import type { UserServicesResolver } from "../src/desktop/main/user-services.js";

// Real WindowCloseGuard + window shell + quit flush on a fake Electron that keeps
// the semantics these bugs need: before-quit is preventable, a window that
// prevents its close cancels the quit, and only non-macOS quits on
// window-all-closed (as in index.ts).
let platform: "win32" | "darwin" = "win32";
type Preventable = { preventDefault: () => void };

class FakeApp extends EventEmitter {
  public readonly windows = new Set<FakeWindow>();
  public closingAll = false;
  public exited = false;
  public getPath(): string { return join(tmpdir(), "coolto-window-close-guard-lifecycle-missing"); }
  public quit(): void {
    if (this.exited) return;
    let prevented = false;
    this.emit("before-quit", { preventDefault: () => { prevented = true; } } satisfies Preventable);
    if (prevented) return;
    this.closingAll = true;
    try {
      for (const window of [...this.windows]) if (!window.attemptClose()) return;
    } finally {
      this.closingAll = false;
    }
    this.exited = true;
  }
}

class FakeWindow extends EventEmitter {
  public destroyed = false;
  public visible = true;
  public readonly sent: string[] = [];
  public readonly webContents = Object.assign(new EventEmitter(), {
    send: (channel: string) => { this.sent.push(channel); },
    isDestroyed: () => this.destroyed,
  });
  public constructor(private readonly owner: FakeApp) { super(); owner.windows.add(this); }
  public close(): void { this.attemptClose(); }
  public attemptClose(): boolean {
    if (this.destroyed) return true;
    let prevented = false;
    this.emit("close", { preventDefault: () => { prevented = true; } } satisfies Preventable);
    if (prevented) return false;
    this.destroyed = true;
    this.visible = false;
    this.owner.windows.delete(this);
    this.emit("closed");
    if (this.owner.windows.size === 0 && !this.owner.closingAll) this.owner.emit("window-all-closed");
    return true;
  }
  public crashRenderer(): void {
    this.webContents.emit("render-process-gone", {}, { reason: "crashed", exitCode: 1 });
  }
  public hide(): void { this.visible = false; }
  public isFullScreen(): boolean { return false; }
  public show(): void { this.visible = true; }
  public isDestroyed(): boolean { return this.destroyed; }
  public isMinimized(): boolean { return false; }
  public restore(): void {}
  public focus(): void {}
  public setAlwaysOnTop(): void {}
}

class FakeTray {
  private destroyed = false;
  public setToolTip(): void {}
  public setContextMenu(): void {}
  public on(): void {}
  public destroy(): void { this.destroyed = true; }
  public isDestroyed(): boolean { return this.destroyed; }
}

const fakeApp = new FakeApp();
fakeApp.setMaxListeners(0);
fakeApp.on("window-all-closed", () => { if (platform !== "darwin") fakeApp.quit(); });
/** Queued answers resolve at once; otherwise the dialog stays open in `openDialogs`. */
const dialogAnswers: number[] = [];
const openDialogs: Array<(response: number) => void> = [];
const dialogs: Array<{ title: string; buttons: string[] }> = [];
let flushCalls = 0;

(globalThis as Record<string, unknown>).__cooltoGuardLifecycleStub = {
  app: fakeApp,
  dialog: {
    showMessageBox: (_window: unknown, options: { title: string; buttons: string[] }) => {
      dialogs.push({ title: options.title, buttons: options.buttons });
      const answer = dialogAnswers.shift();
      if (answer !== undefined) return Promise.resolve({ response: answer });
      return new Promise((resolve) => { openDialogs.push((response) => resolve({ response })); });
    },
  },
  Menu: { buildFromTemplate: (template: unknown) => template },
  Tray: FakeTray,
  nativeImage: { createFromBuffer: () => ({ addRepresentation: () => {} }) },
};
const stubSource = ["app", "dialog", "Menu", "Tray", "nativeImage"]
  .map((name) => `export const ${name} = globalThis.__cooltoGuardLifecycleStub.${name};`)
  .join("\n");
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { WindowCloseGuard } = await import("../src/desktop/main/window-close-guard.js");
const { attachDesktopWindowShell } = await import("../src/desktop/main/desktop-window-shell.js");
const { registerQuitFlush, resetQuitFlush, setPendingQuitFlush } = await import("../src/desktop/main/quit-flush.js");

const services = { flushPending: async () => { flushCalls += 1; } } as unknown as UserServicesResolver;
registerQuitFlush(services);

async function settle(): Promise<void> {
  for (let index = 0; index < 20; index += 1) await new Promise<void>((resolve) => setImmediate(resolve));
}

// Mirrors the wiring in ipc.ts.
function openMainWindow() {
  const window = new FakeWindow(fakeApp);
  const browserWindow = window as unknown as BrowserWindow;
  const shell = attachDesktopWindowShell(browserWindow);
  const guard = new WindowCloseGuard(browserWindow, () => !shell.isQuitting(), () => shell.cancelQuit());
  window.on("close", () => {
    if (shell.isQuitting()) setPendingQuitFlush(services.flushPending().catch(() => {}));
  });
  return { window, shell, guard };
}

const HIDE_BUTTONS = ["保存本地草稿并关闭到托盘", "保留上次本地草稿并关闭到托盘", "取消"];
const QUIT_BUTTONS = ["保存本地草稿并退出", "保留上次本地草稿并退出", "取消"];

before(() => mock.timers.enable({ apis: ["setTimeout"] }));
after(() => mock.timers.reset());
beforeEach(() => {
  fakeApp.windows.clear();
  fakeApp.exited = false;
  dialogAnswers.length = 0;
  openDialogs.length = 0;
  dialogs.length = 0;
  flushCalls = 0;
  resetQuitFlush();
});

for (const os of ["win32", "darwin"] as const) {
  for (const [label, response] of [["取消", 2], ["保存并关闭到托盘", 0], ["保留并关闭到托盘", 1]] as const) {
    test(`${os}: a quit while the close-to-tray prompt is open is dropped cleanly (${label})`, async () => {
      platform = os;
      const { window, shell, guard } = openMainWindow();
      guard.report("dirty");
      window.close(); // X with a dirty draft -> close-to-tray prompt stays open
      await settle();
      fakeApp.quit(); // tray 退出 / Cmd+Q / update install meanwhile
      await settle();
      assert.equal(fakeApp.exited, false);
      assert.equal(shell.isQuitting(), false, "the cancelled quit must not stay half-done");
      assert.deepEqual(dialogs.map((dialog) => dialog.buttons), [HIDE_BUTTONS]);
      openDialogs.shift()!(response);
      await settle();
      if (response === 0) guard.completeSave(true);
      assert.equal(window.visible, response === 2, "the open prompt keeps its close-to-tray meaning");
      window.show();
      guard.report("saved");
      window.close();
      assert.equal(window.destroyed, false, "the close button must still hide to the tray");
      assert.equal(window.visible, false);
      const flushesBefore = flushCalls;
      fakeApp.quit();
      await settle();
      assert.equal(fakeApp.exited, true, "a later quit goes through");
      assert.ok(flushCalls > flushesBefore, "and flushes again first");
    });
  }

  test(`${os}: 保存本地草稿并退出 on a crashed renderer takes the save-failure path`, async () => {
    platform = os;
    const { window, shell, guard } = openMainWindow();
    guard.report("dirty");
    window.crashRenderer();
    dialogAnswers.push(0);
    fakeApp.quit();
    await settle();
    assert.deepEqual(window.sent, [], "nothing can answer a save request");
    assert.equal(shell.isQuitting(), false, "the quit is aborted, not left hanging");
    assert.equal(fakeApp.exited, false);
    dialogAnswers.push(1);
    fakeApp.quit();
    await settle();
    assert.equal(dialogs.at(-1)?.title, "本地自动保存失败");
    assert.deepEqual(dialogs.at(-1)?.buttons, QUIT_BUTTONS);
    assert.equal(fakeApp.exited, true, "保留上次本地草稿并退出 still quits");
  });

  test(`${os}: a renderer that dies while saving before quit fails the save`, async () => {
    platform = os;
    const { window, shell, guard } = openMainWindow();
    guard.report("dirty");
    dialogAnswers.push(0);
    fakeApp.quit();
    await settle();
    assert.deepEqual(window.sent, ["window:save-before-close"]);
    window.crashRenderer();
    assert.equal(shell.isQuitting(), false);
    window.show();
    dialogAnswers.push(2);
    window.close();
    await settle();
    assert.equal(dialogs.at(-1)?.title, "本地自动保存失败");
    assert.deepEqual(dialogs.at(-1)?.buttons, HIDE_BUTTONS);
    assert.equal(window.destroyed, false);
    assert.equal(fakeApp.exited, false);
  });

  test(`${os}: a reloaded renderer that reports again can save before quit`, async () => {
    platform = os;
    const { window, guard } = openMainWindow();
    guard.report("dirty");
    window.crashRenderer();
    guard.report("dirty"); // the reloaded page reports its own state
    dialogAnswers.push(0);
    fakeApp.quit();
    await settle();
    assert.equal(dialogs.at(-1)?.title, "还有修改尚未保存");
    assert.deepEqual(window.sent, ["window:save-before-close"]);
    guard.completeSave(true);
    await settle();
    assert.equal(fakeApp.exited, true);
  });
}
