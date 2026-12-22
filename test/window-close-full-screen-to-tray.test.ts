import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { register } from "node:module";
import test, { afterEach, beforeEach } from "node:test";

import type { BrowserWindow } from "electron";

// macOS: ordering out a window that is still in native full screen leaves its
// full-screen Space behind as an empty black screen. Electron's documented way is
// to leave full screen first and hide on "leave-full-screen".
const dialogAnswers: number[] = [];
(globalThis as Record<string, unknown>).__cooltoFullScreenStub = {
  app: { on: () => undefined, quit: () => undefined },
  dialog: { showMessageBox: async () => ({ response: dialogAnswers.shift() ?? 2 }) },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(
  ["app", "dialog"].map((name) => `export const ${name} = globalThis.__cooltoFullScreenStub.${name};`).join("\n"),
)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { WindowCloseGuard } = await import("../src/desktop/main/window-close-guard.js");

class FullScreenWindow extends EventEmitter {
  public fullScreen = true;
  public destroyed = false;
  /** Whether the window was in full screen, one entry per hide() call. */
  public readonly hides: boolean[] = [];
  public readonly webContents = Object.assign(new EventEmitter(), {
    send: () => undefined, isDestroyed: () => this.destroyed,
  });
  public isFullScreen(): boolean { return this.fullScreen; }
  public setFullScreen(value: boolean): void {
    assert.equal(value, false);
    setImmediate(() => {
      this.fullScreen = false;
      this.emit("leave-full-screen");
    });
  }
  public hide(): void {
    if (this.destroyed) throw new Error("Object has been destroyed");
    this.hides.push(this.fullScreen);
  }
  public isDestroyed(): boolean { return this.destroyed; }
  public close(): void { this.emit("close", { preventDefault: () => undefined }); }
}

const originalPlatform = process.platform;
const setPlatform = (value: NodeJS.Platform) => Object.defineProperty(process, "platform", { value });
beforeEach(() => { dialogAnswers.length = 0; });
afterEach(() => setPlatform(originalPlatform));

async function settle(): Promise<void> {
  for (let index = 0; index < 10; index += 1) await new Promise((resolve) => setImmediate(resolve));
}

function open(): { window: FullScreenWindow; guard: InstanceType<typeof WindowCloseGuard> } {
  const window = new FullScreenWindow();
  return { window, guard: new WindowCloseGuard(window as unknown as BrowserWindow, () => true) };
}

test("macOS: closing a full-screen window leaves full screen before hiding to the tray", async () => {
  setPlatform("darwin");
  const { window } = open();
  window.close();
  await settle();
  assert.deepEqual(window.hides, [false]);
});

test("macOS: the close-to-tray prompt also leaves full screen before hiding", async () => {
  setPlatform("darwin");
  const { window, guard } = open();
  guard.report("dirty");
  dialogAnswers.push(1);
  window.close();
  await settle();
  assert.deepEqual(window.hides, [false]);
});

test("macOS: a window destroyed while leaving full screen is not touched again", async () => {
  setPlatform("darwin");
  const { window } = open();
  window.close();
  window.destroyed = true;
  await settle();
  assert.deepEqual(window.hides, []);
});

test("Windows hides at once and stays full screen for when it is shown again", async () => {
  setPlatform("win32");
  const { window } = open();
  window.close();
  await settle();
  assert.deepEqual(window.hides, [true]);
  assert.equal(window.fullScreen, true);
});
