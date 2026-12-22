import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { register } from "node:module";
import test, { beforeEach } from "node:test";

import type { BrowserWindow } from "electron";

// Closing to the tray keeps the page and its unsaved edits alive, so the guard's
// idea of "saved" has to stay true to the page after a close-to-tray prompt.
const openDialogs: Array<(response: number) => void> = [];
const dialogTitles: string[] = [];
(globalThis as Record<string, unknown>).__cooltoTrayPromptStub = {
  app: { on: () => undefined, quit: () => undefined },
  dialog: {
    showMessageBox: (_window: unknown, options: { title: string }) => {
      dialogTitles.push(options.title);
      return new Promise((resolve) => { openDialogs.push((response) => resolve({ response })); });
    },
  },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(
  ["app", "dialog"].map((name) => `export const ${name} = globalThis.__cooltoTrayPromptStub.${name};`).join("\n"),
)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { WindowCloseGuard } = await import("../src/desktop/main/window-close-guard.js");

class FakeWindow extends EventEmitter {
  public visible = true;
  public closed = false;
  public readonly sent: string[] = [];
  public readonly webContents = Object.assign(new EventEmitter(), {
    send: (channel: string) => { this.sent.push(channel); }, isDestroyed: () => false,
  });
  public close(): void {
    let prevented = false;
    this.emit("close", { preventDefault: () => { prevented = true; } });
    if (!prevented) this.closed = true;
  }
  public hide(): void { this.visible = false; }
  public show(): void { this.visible = true; }
  public isFullScreen(): boolean { return false; }
  public isDestroyed(): boolean { return false; }
}

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

beforeEach(() => {
  openDialogs.length = 0;
  dialogTitles.length = 0;
});

function open() {
  const window = new FakeWindow();
  const app = { quitting: false, quits: 0 };
  const guard = new WindowCloseGuard(
    window as unknown as BrowserWindow, () => !app.quitting, () => { app.quitting = false; },
    () => { app.quits += 1; },
  );
  return { window, app, guard };
}

test("quitting later still warns about an edit that failed to save and was only closed to the tray", async () => {
  const { window, app, guard } = open();
  guard.report("error"); // the page keeps the edit on screen but could not store it
  window.close();
  openDialogs.shift()!(1); // 保留上次本地草稿并关闭到托盘
  await settle();
  assert.equal(window.visible, false);

  app.quitting = true;
  window.close(); // 退出 Coolto from the tray: the edit exists only in that page
  await settle();
  assert.equal(window.closed, false, "the app must not drop the edit silently");
  assert.equal(window.visible, true, "the prompt is about an edit the user can see again");
  assert.deepEqual(dialogTitles, ["本地自动保存失败", "本地自动保存失败"]);
});

test("a quit from the tray that the experience page blocks shows the page with the unsaved edit", () => {
  const { window, app, guard } = open();
  guard.report("idle");
  window.close();
  assert.equal(window.visible, false);
  app.quitting = true;
  window.webContents.emit("will-prevent-unload", { preventDefault: () => undefined });
  assert.equal(app.quitting, false);
  assert.equal(window.visible, true, "otherwise 退出 seems to do nothing");
});

test("a second close-to-tray prompt answered with save hides again instead of quitting the app", async () => {
  const { window, app, guard } = open();
  guard.report("dirty");
  window.close();
  openDialogs.shift()!(0);
  await settle();
  window.close(); // X again while the page is still saving: another prompt opens
  await settle();
  guard.completeSave(true); // the first save lands
  assert.equal(window.visible, false);
  openDialogs.shift()!(0);
  await settle();
  guard.completeSave(true);
  assert.deepEqual(window.sent, ["window:save-before-close", "window:save-before-close"]);
  assert.equal(app.quits, 0, "close to tray never quits the app");
  assert.equal(window.visible, false);
});
