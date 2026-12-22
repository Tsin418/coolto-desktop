import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, before, mock } from "node:test";

import type { BrowserWindow } from "electron";

import type { UserServicesResolver } from "../src/desktop/main/user-services.js";

// Quitting with a dirty draft: before-quit flushes the transcript, then the close
// is prevented for the prompt. The agent keeps running while the prompt is open,
// so answering "...并退出" must save the transcript again before the process exits.
class FakeApp extends EventEmitter {
  public readonly windows = new Set<FakeWindow>();
  public exited = false;
  public getPath(): string { return join(tmpdir(), "coolto-quit-prompt-flush-missing"); }
  public quit(): void {
    if (this.exited) return;
    let prevented = false;
    this.emit("before-quit", { preventDefault: () => { prevented = true; } });
    if (prevented) return;
    for (const window of [...this.windows]) if (!window.attemptClose()) return;
    this.exited = true; // the process is gone: work nobody awaited is lost
  }
}

class FakeWindow extends EventEmitter {
  public destroyed = false;
  public readonly webContents = Object.assign(new EventEmitter(), {
    send: () => undefined,
    isDestroyed: () => this.destroyed,
  });
  public constructor(private readonly owner: FakeApp) { super(); owner.windows.add(this); }
  public attemptClose(): boolean {
    let prevented = false;
    this.emit("close", { preventDefault: () => { prevented = true; } });
    if (prevented) return false;
    this.destroyed = true;
    this.owner.windows.delete(this);
    this.emit("closed");
    return true;
  }
  public isDestroyed(): boolean { return this.destroyed; }
  public show(): void {}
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
let answerPrompt!: (response: number) => void;
(globalThis as Record<string, unknown>).__cooltoQuitPromptStub = {
  app: fakeApp,
  dialog: {
    showMessageBox: () => new Promise((resolve) => {
      answerPrompt = (response) => resolve({ response });
    }),
  },
  Menu: { buildFromTemplate: (template: unknown) => template },
  Tray: FakeTray,
  nativeImage: { createFromBuffer: () => ({ addRepresentation: () => {} }) },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(["app", "dialog", "Menu", "Tray", "nativeImage"]
  .map((name) => `export const ${name} = globalThis.__cooltoQuitPromptStub.${name};`).join("\n"))}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { WindowCloseGuard } = await import("../src/desktop/main/window-close-guard.js");
const { attachDesktopWindowShell } = await import("../src/desktop/main/desktop-window-shell.js");
const { registerQuitFlush, resetQuitFlush, setPendingQuitFlush } = await import("../src/desktop/main/quit-flush.js");

let transcript = 0;
const flushes: Array<{ transcript: number; land: () => void }> = [];
const services = {
  flushPending: () => new Promise<void>((resolve) => { flushes.push({ transcript, land: resolve }); }),
} as unknown as UserServicesResolver;
registerQuitFlush(services);

async function settle(): Promise<void> {
  for (let index = 0; index < 30; index += 1) await new Promise<void>((resolve) => setImmediate(resolve));
}

before(() => mock.timers.enable({ apis: ["setTimeout"] }));
after(() => mock.timers.reset());

for (const [label, response] of [["保存本地草稿并退出", 0], ["保留上次本地草稿并退出", 1]] as const) {
  test(`${label}: the app exits only after what the agent wrote behind the prompt is saved`, async () => {
    fakeApp.exited = false;
    flushes.length = 0;
    resetQuitFlush();
    // Mirrors the wiring in ipc.ts.
    const window = new FakeWindow(fakeApp);
    const shell = attachDesktopWindowShell(window as unknown as BrowserWindow);
    const guard = new WindowCloseGuard(
      window as unknown as BrowserWindow, () => !shell.isQuitting(), () => shell.cancelQuit(),
    );
    window.on("close", () => {
      if (shell.isQuitting()) setPendingQuitFlush(services.flushPending().catch(() => {}));
    });
    guard.report("dirty");

    fakeApp.quit();
    await settle();
    assert.equal(flushes.length, 1, "before-quit started the first flush");
    flushes[0]!.land();
    await settle(); // the quit resumes, the close is prevented, the prompt is open

    transcript += 1; // the agent writes more while the user reads the prompt
    answerPrompt(response);
    await settle();
    if (response === 0) guard.completeSave(true);
    await settle();

    const latest = flushes.filter((entry) => entry.transcript === transcript);
    assert.ok(latest.length > 0, "the current transcript is saved");
    assert.equal(fakeApp.exited, false, "the exit waits while that save is in flight");
    for (const entry of latest) entry.land();
    await settle();
    assert.equal(fakeApp.exited, true, "and goes through once it landed");
  });
}
