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
  public getBounds() { return { x: 40, y: 60, width: 360, height: 640 }; }
  public loadFile(): Promise<void> { return Promise.resolve(); }
  public loadURL(): Promise<void> { return Promise.resolve(); }
  public close(): void { this.emit("close"); this.destroyed = true; this.emit("closed"); }
}
const display = { id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
(globalThis as Record<string, unknown>).__fillPadStub = {
  app: { getPath: () => userData, getLocale: () => "zh-CN", isPackaged: true },
  BrowserWindow: FakeWindow,
  screen: { getDisplayMatching: () => display, getAllDisplays: () => [display] },
};
const stub = ["app", "BrowserWindow", "screen"]
  .map((name) => `export const ${name} = globalThis.__fillPadStub.${name};`).join("\n");
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: "data:text/javascript,${encodeURIComponent(stub)}", shortCircuit: true };
  return next(specifier, context);
}`)}`);
// The built main process is CommonJS, where the folder of the file is known.
(globalThis as Record<string, unknown>).__dirname = userData;
const { FillPadWindow, FILL_PAD_CHANGED } = await import("../src/desktop/main/fill-pad/fill-pad-window.js");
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
