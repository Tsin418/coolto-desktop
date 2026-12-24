import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import type { BrowserWindow as Window } from "electron";

const userData = await mkdtemp(join(tmpdir(), "coolto-fill-pad-"));
after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const made: FakeWindow[] = [];
class FakeWindow extends EventEmitter {
  public destroyed = false;
  public sent: string[] = [];
  public webContents = Object.assign(new EventEmitter(), {
    send: (channel: string) => this.sent.push(channel), setWindowOpenHandler: (handler: () => unknown) => { this.openHandler = handler; },
  });
  public openHandler: (() => unknown) | undefined;
  public constructor(public readonly options: Record<string, never>) { super(); made.push(this); }
  public isDestroyed(): boolean { return this.destroyed; }
  public isMinimized(): boolean { return false; }
  public show(): void {}
  public focus(): void {}
  public setAlwaysOnTop(): void {}
  public setVisibleOnAllWorkspaces(): void {}
  public bounds = { x: 40, y: 60, width: 360, height: 640 };
  public getBounds() { return { ...this.bounds }; }
  public setBounds(bounds: FakeWindow["bounds"]): void { this.bounds = { ...bounds }; }
  public loadFile(): Promise<void> { return Promise.resolve(); }
  public loadURL(): Promise<void> { return Promise.resolve(); }
  /** A page may take its time to leave, or never do. */
  public close(): void { this.emit("close"); }
  public destroy(): void { this.destroyed = true; this.emit("closed"); }
}
const wide = { x: 0, y: 0, width: 1920, height: 1040 };
const display = { id: 1, workArea: { ...wide } };
(globalThis as Record<string, unknown>).__fillPadStub = {
  app: { getPath: () => userData, getLocale: () => "zh-CN", isPackaged: true },
  BrowserWindow: FakeWindow,
  clipboard: { writeText: () => undefined },
  screen: { getDisplayMatching: () => display, getAllDisplays: () => [display] },
};
const stub = ["app", "BrowserWindow", "screen", "clipboard"]
  .map((name) => `export const ${name} = globalThis.__fillPadStub.${name};`).join("\n");
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: "data:text/javascript,${encodeURIComponent(stub)}", shortCircuit: true };
  return next(specifier, context);
}`)}`);
// The built main process is CommonJS, where the folder of the file is known.
(globalThis as Record<string, unknown>).__dirname = userData;
const { FillPadWindow, FILL_PAD_CHANGED } = await import("../src/desktop/main/fill-pad/fill-pad-window.js");
const { registerFillPad } = await import("../src/desktop/main/fill-pad/register-fill-pad.js");
const signal = await import("../src/desktop/main/fill-pad/fill-pad-signal.js");

test("there is one window, sandboxed and on top, that is told about changes and keeps its place", async () => {
  const pad = new FillPadWindow({ getBounds: () => display.workArea } as unknown as Window);
  pad.open();
  pad.open();
  assert.equal(made.length, 1);
  const [window] = made as [FakeWindow];
  const options = window.options as unknown as { alwaysOnTop: boolean; webPreferences: Record<string, unknown> };
  assert.equal(options.alwaysOnTop, true);
  assert.equal(options.webPreferences.sandbox, true);
  assert.equal(options.webPreferences.contextIsolation, true);
  assert.equal(options.webPreferences.nodeIntegration, false);
  assert.deepEqual(window.openHandler?.(), { action: "deny" });
  let stopped = 0;
  window.webContents.emit("will-navigate", { preventDefault: () => { stopped += 1; } });
  assert.equal(stopped, 1);
  assert.ok(pad.owns(window.webContents));
  assert.ok(!pad.owns({}));

  signal.setFillPadHandle({ changed: () => pad.changed(), close: () => pad.close() });
  signal.fillPadDataChanged();
  assert.ok(window.sent.includes(FILL_PAD_CHANGED));
  signal.closeFillPad();
  assert.equal(pad.isOpen, false);
  assert.ok(!pad.owns(window.webContents));
  assert.deepEqual(JSON.parse(await readFile(join(userData, "fill-pad.json"), "utf8")), window.getBounds());
  pad.open();
  assert.equal(made.length, 2);
});

test("closing drops what was read, at once, and the next click opens it again", () => {
  made.length = 0;
  let closed = 0;
  const pad = new FillPadWindow({ getBounds: () => wide } as unknown as Window, () => { closed += 1; });
  for (let turn = 1; turn <= 3; turn += 1) {
    pad.open();
    pad.close();
    pad.close();
    assert.equal(closed, turn);
    assert.equal(made[turn - 1]!.destroyed, true);
  }
  pad.open();
  assert.ok(pad.isOpen && pad.owns(made[3]!.webContents));
  // Closed by the system, as with Alt+F4 or the red button of macOS.
  made[3]!.close();
  made[3]!.destroy();
  assert.equal(closed, 4);
  assert.equal(pad.isOpen, false);
});

test("a page that crashed does not leave an empty window on top of everything", () => {
  made.length = 0;
  const pad = new FillPadWindow({ getBounds: () => wide } as unknown as Window);
  pad.open();
  made[0]!.webContents.emit("render-process-gone", {}, { reason: "crashed" });
  assert.equal(made[0]!.destroyed, true);
  pad.open();
  assert.equal(made.length, 2);
});

test("asked for again after its screen went away, the open window comes back into view", () => {
  made.length = 0;
  const pad = new FillPadWindow({ getBounds: () => wide } as unknown as Window);
  pad.open();
  const [window] = made as [FakeWindow];
  window.bounds = { x: 2600, y: 200, width: 360, height: 640 };
  pad.open();
  assert.equal(made.length, 1);
  assert.ok(window.bounds.x >= 0 && window.bounds.x + window.bounds.width <= wide.width);
  const kept = { ...window.bounds };
  pad.open();
  assert.deepEqual(window.bounds, kept);
});

test("a screen with little room, as at 200% scaling, sets smaller limits instead of cutting the window off", () => {
  made.length = 0;
  display.workArea = { x: 0, y: 0, width: 683, height: 360 };
  try {
    new FillPadWindow({ getBounds: () => wide } as unknown as Window).open();
    const options = made[0]!.options as unknown as { height: number; minHeight: number; minWidth: number };
    assert.deepEqual([options.height, options.minHeight, options.minWidth], [360, 360, 300]);
  } finally { display.workArea = { ...wide }; }
});

test("the window is granted no permission, and the main window keeps its own", async () => {
  let asked: ((asking: unknown, permission: string, answer: (granted: boolean) => void) => void) | undefined;
  let checked: ((asking: unknown) => boolean) | undefined;
  const session = {
    setPermissionRequestHandler: (handler: typeof asked) => { asked = handler; },
    setPermissionCheckHandler: (handler: typeof checked) => { checked = handler; },
  };
  const main = Object.assign(new EventEmitter(), {
    isDestroyed: () => false, getBounds: () => display.workArea, webContents: { session, send: () => undefined },
  });
  const handlers = new Map<string, (event: unknown, value?: unknown) => unknown>();
  registerFillPad({ handle: (channel: string, handler: never) => handlers.set(channel, handler) } as never, main as never, {} as never);
  const frame = {};
  Object.assign(main.webContents, { mainFrame: frame });
  await handlers.get("fill-pad:open")!({ sender: main.webContents, senderFrame: frame });
  const pad = made.at(-1)!.webContents;
  const granted: boolean[] = [];
  for (const asking of [pad, main.webContents]) asked!(asking, "clipboard-read", (answer) => granted.push(answer));
  assert.deepEqual(granted, [false, true]);
  assert.deepEqual([pad, main.webContents, null].map((asking) => checked!(asking)), [false, true, true]);
  main.emit("closed");
  assert.equal(made.at(-1)!.destroyed, true, "nothing stays on top once the main window is gone");
});
