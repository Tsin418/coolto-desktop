import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, before, beforeEach, mock } from "node:test";

import type { BrowserWindow } from "electron";

import type { UserServicesResolver } from "../src/desktop/main/user-services.js";

// Drives the real WindowCloseGuard + desktop window shell + quit flush against
// a fake Electron that keeps the semantics these bugs depend on: before-quit
// can be prevented, a window that prevents its close cancels the in-progress
// quit, and window-all-closed only quits off macOS (as in index.ts).
type Platform = "win32" | "darwin";
type PreventableEvent = { preventDefault: () => void };

let platform: Platform = "win32";

class FakeApp extends EventEmitter {
  public readonly windows = new Set<FakeWindow>();
  public closingAll = false;
  public exited = false;

  public getPath(): string {
    return join(tmpdir(), "coolto-window-close-quit-blocked-missing");
  }

  public quit(): void {
    if (this.exited) return;
    let prevented = false;
    this.emit("before-quit", { preventDefault: () => { prevented = true; } });
    if (prevented) return;
    this.closingAll = true;
    try {
      for (const window of [...this.windows]) {
        if (!window.attemptClose()) return;
      }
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
  /** Simulates a page whose beforeunload handler cancels the unload. */
  public blockUnload = false;
  public readonly webContents = Object.assign(new EventEmitter(), {
    send: (channel: string) => { this.sent.push(channel); },
    isDestroyed: () => this.destroyed,
  });

  public constructor(private readonly owner: FakeApp) {
    super();
    owner.windows.add(this);
  }

  public close(): void {
    this.attemptClose();
  }

  public attemptClose(): boolean {
    if (this.destroyed) return true;
    let prevented = false;
    this.emit("close", { preventDefault: () => { prevented = true; } } satisfies PreventableEvent);
    if (prevented) return false;
    if (this.blockUnload) {
      this.webContents.emit("will-prevent-unload", { preventDefault: () => {} });
      return false;
    }
    this.destroyed = true;
    this.visible = false;
    this.owner.windows.delete(this);
    this.emit("closed");
    if (this.owner.windows.size === 0 && !this.owner.closingAll) {
      this.owner.emit("window-all-closed");
    }
    return true;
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
fakeApp.setMaxListeners(0); // each test attaches a fresh shell, as macOS activate does
fakeApp.on("window-all-closed", () => {
  if (platform !== "darwin") fakeApp.quit();
});
const dialogResponses: number[] = [];
const dialogButtons: string[][] = [];
let flushCalls = 0;

(globalThis as Record<string, unknown>).__cooltoQuitBlockedStub = {
  app: fakeApp,
  dialog: {
    showMessageBox: async (_window: unknown, options: { buttons: string[] }) => {
      dialogButtons.push(options.buttons);
      return { response: dialogResponses.shift() ?? 2 };
    },
  },
  Menu: { buildFromTemplate: (template: unknown) => template },
  Tray: FakeTray,
  nativeImage: { createFromBuffer: () => ({ addRepresentation: () => {} }) },
};
const stubSource = ["app", "dialog", "Menu", "Tray", "nativeImage"]
  .map((name) => `export const ${name} = globalThis.__cooltoQuitBlockedStub.${name};`)
  .join("\n");
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
const hooks = `export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const { WindowCloseGuard } = await import("../src/desktop/main/window-close-guard.js");
const { attachDesktopWindowShell } = await import("../src/desktop/main/desktop-window-shell.js");
const { registerQuitFlush, resetQuitFlush, setPendingQuitFlush } = await import(
  "../src/desktop/main/quit-flush.js"
);

const services = {
  flushPending: async () => { flushCalls += 1; },
} as unknown as UserServicesResolver;
registerQuitFlush(services);

async function settle(): Promise<void> {
  for (let index = 0; index < 20; index += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

// Mirrors the wiring in ipc.ts.
function openMainWindow() {
  const window = new FakeWindow(fakeApp);
  const browserWindow = window as unknown as BrowserWindow;
  const shell = attachDesktopWindowShell(browserWindow);
  const guard = new WindowCloseGuard(
    browserWindow,
    () => !shell.isQuitting(),
    () => shell.cancelQuit(),
  );
  window.on("close", () => {
    if (!shell.isQuitting()) return;
    setPendingQuitFlush(services.flushPending().catch(() => {}));
  });
  return { window, shell, guard };
}

before(() => mock.timers.enable({ apis: ["setTimeout"] }));
after(() => mock.timers.reset());
beforeEach(() => {
  fakeApp.windows.clear();
  fakeApp.exited = false;
  dialogResponses.length = 0;
  flushCalls = 0;
  resetQuitFlush();
});

for (const os of ["win32", "darwin"] as const) {
  test(`${os}: a page that blocks quitting is told, and can quit once its edits are settled`, async () => {
    platform = os;
    const { window, shell, guard } = openMainWindow();
    window.blockUnload = true;
    window.hide();
    fakeApp.quit();
    await settle();
    assert.deepEqual(window.sent, ["window:quit-blocked"]);
    assert.equal(window.visible, true, "the question must be seen, also when quitting from the tray");
    assert.equal(shell.isQuitting(), false);

    // The user stays: the close button still only hides the window.
    window.close();
    assert.equal(window.destroyed, false);
    assert.equal(window.visible, false);

    window.blockUnload = false;
    const flushed = flushCalls;
    guard.quit();
    await settle();
    assert.equal(fakeApp.exited, true);
    assert.ok(flushCalls > flushed, "work done behind the question is saved too");
  });
}

test("a page that blocks a reload is not asked about quitting", async () => {
  const { window } = openMainWindow();
  window.webContents.emit("will-prevent-unload", { preventDefault: () => {} });
  await settle();
  assert.deepEqual(window.sent, []);
});
