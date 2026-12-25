import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, beforeEach } from "node:test";

import type { BrowserWindow } from "electron";

// The X hides Coolto to the tray, which nobody expects the first time. It says so once and lets
// the user quit instead; the answer is the setting from then on.
const userData = await mkdtemp(join(tmpdir(), "coolto-close-to-tray-"));
const prefsPath = join(userData, "desktop-shell.json");
const realPlatform = process.platform;
const asked: Array<{ message: string; buttons: string[]; cancelId: number }> = [];
let answers: number[] = [];
let quits = 0;
/** Every effect a press can have says so here; a test waits for that, not for a while. */
const effects = new EventEmitter();
const happened = () => { effects.emit("effect"); };

class FakeTray {
  public setToolTip(): void {}
  public setContextMenu(): void {}
  public on(): void {}
  public destroy(): void {}
  public isDestroyed(): boolean { return false; }
}
const app = Object.assign(new EventEmitter(), {
  getPath: () => userData, quit: () => { quits += 1; happened(); },
});
app.setMaxListeners(0);
(globalThis as Record<string, unknown>).__closeToTrayStub = {
  app, Tray: FakeTray,
  dialog: {
    showMessageBox: async (_window: unknown, options: typeof asked[number]) => {
      asked.push(options);
      happened();
      return { response: answers.shift() ?? options.cancelId };
    },
  },
  Menu: { buildFromTemplate: (template: unknown) => template },
  nativeImage: { createFromBuffer: () => ({ addRepresentation: () => {} }) },
};
const stub = ["app", "dialog", "Menu", "Tray", "nativeImage"]
  .map((name) => `export const ${name} = globalThis.__closeToTrayStub.${name};`).join("\n");
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: "data:text/javascript,${encodeURIComponent(stub)}", shortCircuit: true };
  return next(specifier, context);
}`)}`);
const { WindowCloseGuard } = await import("../src/desktop/main/window-close-guard.js");
const { attachDesktopWindowShell } = await import("../src/desktop/main/desktop-window-shell.js");

const on = (platform: string) => Object.defineProperty(process, "platform", { value: platform });
after(async () => {
  on(realPlatform);
  await rm(userData, { recursive: true, force: true, maxRetries: 5 });
});
beforeEach(async () => {
  asked.length = 0; answers = []; quits = 0;
  await rm(prefsPath, { force: true });
});

class FakeWindow extends EventEmitter {
  public visible = true;
  public readonly webContents = Object.assign(new EventEmitter(), { send: () => {}, isDestroyed: () => false });
  public hide(): void { this.visible = false; happened(); }
  public show(): void { this.visible = true; }
  public isDestroyed(): boolean { return false; }
  public isFullScreen(): boolean { return false; }
  /** The shell calls it once it has read the saved choice. */
  public setAlwaysOnTop(): void { this.emit("choice-read"); }
}

/** The limit is only there to end a press that leads nowhere; one that works never waits for it. */
async function reached(done: () => boolean): Promise<void> {
  const signal = AbortSignal.timeout(60_000);
  while (!done()) await once(effects, "effect", { signal });
  // What follows the effect without waiting for the disk, such as closing the question.
  await new Promise((resolve) => setImmediate(resolve));
}
async function open() {
  const window = new FakeWindow();
  const read = once(window, "choice-read");
  const shell = attachDesktopWindowShell(window as unknown as BrowserWindow);
  const guard = new WindowCloseGuard(window as unknown as BrowserWindow, () => !shell.isQuitting(),
    () => shell.cancelQuit(), () => app.quit(), shell);
  await read;
  /** `done`: what this press leads to. */
  const pressX = async (done: () => boolean) => {
    window.emit("close", { preventDefault: () => {} });
    await reached(done);
  };
  return { window, shell, guard, pressX };
}
const stored = async () => JSON.parse(await readFile(prefsPath, "utf8"));

for (const platform of ["win32", "linux"]) {
  test(`${platform}: the first X explains the tray, later ones just hide, also after a restart`, async () => {
    on(platform);
    answers = [0];
    const first = await open();
    await first.pressX(() => !first.window.visible);
    assert.equal(first.window.visible, false);
    assert.match(asked[0]!.message, /托盘/u);
    assert.deepEqual(asked[0]!.buttons, ["留在托盘", "退出 Coolto", "取消"]);
    first.window.show();
    await first.pressX(() => !first.window.visible);
    const restarted = await open();
    await restarted.pressX(() => !restarted.window.visible);
    assert.equal(restarted.window.visible, false);
    assert.deepEqual([asked.length, quits], [1, 0]);
  });
}

test("choosing to quit quits now and with every later X, until the setting changes", async () => {
  on("win32");
  answers = [1];
  const { shell, pressX, window } = await open();
  await pressX(() => quits === 1);
  assert.deepEqual([quits, shell.prefs().closeToTray], [1, false]);
  await pressX(() => quits === 2);
  assert.deepEqual([quits, asked.length], [2, 1]);
  await shell.setCloseToTray(true);
  await pressX(() => !window.visible);
  assert.deepEqual([quits, asked.length, window.visible], [2, 1, false]);
});

test("leaving the question open keeps the window, and it is asked again", async () => {
  on("win32");
  const { pressX, window } = await open();
  await pressX(() => asked.length === 1);
  assert.deepEqual([window.visible, quits], [true, 0]);
  answers = [0];
  await pressX(() => !window.visible);
  assert.equal(asked.length, 2);
  assert.equal(window.visible, false);
});

test("macOS hides without a word: the red button and Cmd+Q mean what they always do", async () => {
  on("darwin");
  for (const choice of [{}, { closeToTray: false }]) {
    await writeFile(prefsPath, JSON.stringify(choice));
    const { pressX, window } = await open();
    await pressX(() => !window.visible || asked.length > 0);
    assert.deepEqual([window.visible, asked.length, quits], [false, 0, 0]);
  }
});

test("quitting on X still asks about resume changes first", async () => {
  on("win32");
  await writeFile(prefsPath, JSON.stringify({ closeToTray: false }));
  const { guard, pressX, window } = await open();
  guard.report("dirty");
  await pressX(() => quits === 1);
  // The quit it starts is the one that asks; nothing is hidden or lost here.
  assert.deepEqual([quits, window.visible], [1, true]);
});

test("one setting never resets another", async () => {
  on("win32");
  const { shell } = await open();
  await shell.setCloseToTray(false);
  await shell.setAlwaysOnTop(true);
  assert.deepEqual(shell.prefs(), { alwaysOnTop: true, closeToTray: false });
  const { alwaysOnTop, closeToTray } = await stored();
  assert.deepEqual([alwaysOnTop, closeToTray], [true, false]);
});
