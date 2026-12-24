import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";

import { browserElectronStub } from "./support/browser-electron-stub.js";

// Electron hands every window.open() to setWindowOpenHandler even without user activation, so
// the host decides: only a fresh real gesture opens a foreground tab; script popups go to the
// background and are capped per window.
type OpenHandler = (details: { url: string; disposition: string }) => { action: string };

class FakeContents extends EventEmitter {
  url = "";
  openHandler: OpenHandler | undefined;
  readonly navigationHistory = { canGoBack: () => false, canGoForward: () => false, length: () => 1,
    getAllEntries: () => [{ url: this.url }], getActiveIndex: () => 0 };
  isDestroyed(): boolean { return false; }
  getURL(): string { return this.url; }
  getTitle(): string { return ""; }
  isLoading(): boolean { return false; }
  loadURL(url: string): Promise<void> { this.url = url; return Promise.resolve(); }
  setUserAgent(): void {}
  setWindowOpenHandler(handler: OpenHandler): void { this.openHandler = handler; }
  setZoomFactor(): void {}
  getZoomFactor(): number { return 1; }
  focus(): void {}
  isFocused(): boolean { return false; }
  stop(): void {}
  stopFindInPage(): void {}
}
class FakeView {
  readonly webContents = new FakeContents();
  visible = true;
  setBounds(): void {}
  setVisible(visible: boolean): void { this.visible = visible; }
}
class FakeWindow extends EventEmitter {
  readonly webContents = new FakeContents();
  readonly contentView = { addChildView() {}, removeChildView() {} };
  isDestroyed(): boolean { return false; }
  getContentSize(): number[] { return [1000, 800]; }
  close(): void {}
}
const stub = browserElectronStub();
stub.WebContentsView = FakeView;
stub.BrowserWindow = FakeWindow;
Object.defineProperty(process.versions, "chrome", { value: "146.0.0.0", configurable: true });

const { BrowserTabManager } = await import("../src/desktop/main/browser/browser-tab-manager.js");
const { BrowserShortcutRouter } = await import("../src/desktop/main/browser/browser-shortcut-router.js");
const { SCRIPT_POPUP_LIMIT, SCRIPT_POPUP_WINDOW_MS } = await import("../src/desktop/main/browser/browser-popup-policy.js");

function setup() {
  const presentation = { locale: () => "zh-CN" as const, theme: () => "light" as const, homeTask: () => null };
  const tabs = new BrowserTabManager(new FakeWindow() as never, () => undefined, presentation,
    new BrowserShortcutRouter({
      getContext: () => ({ downloadOpen: false, findOpen: false, inspectorOpen: false, isLoading: false }),
    } as never));
  const jobs = tabs.newTab("https://jobs.example/apply");
  const contents = jobs.view.webContents as unknown as FakeContents;
  const open = (path: string) =>
    contents.openHandler!({ url: `https://popup.example/${path}`, disposition: "foreground-tab" });
  return { tabs, jobs, contents, open };
}

test("script popups open in the background and are capped per window", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { tabs, jobs, open } = setup();
  for (let i = 0; i < 20; i += 1) assert.deepEqual(open(`spam-${i}`), { action: "deny" });
  assert.equal(tabs.activeTab()?.id, jobs.id, "active tab unchanged");
  assert.equal(tabs.allTabs().length, 1 + SCRIPT_POPUP_LIMIT);
  for (const tab of tabs.allTabs()) {
    assert.equal((tab.view as unknown as FakeView).visible, tab.id === jobs.id);
  }
  t.mock.timers.tick(SCRIPT_POPUP_WINDOW_MS);
  open("later");
  assert.equal(tabs.allTabs().length, 2 + SCRIPT_POPUP_LIMIT, "budget refills after the window");
  assert.equal(tabs.activeTab()?.id, jobs.id);
});

test("popups from popups share the same budget", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { tabs, open } = setup();
  open("first");
  const child = tabs.allTabs()[1]!.view.webContents as unknown as FakeContents;
  for (let i = 0; i < 20; i += 1) {
    child.openHandler!({ url: `https://popup.example/child-${i}`, disposition: "foreground-tab" });
  }
  assert.equal(tabs.allTabs().length, 1 + SCRIPT_POPUP_LIMIT);
});

test("a fresh click or key press opens one foreground tab, like a user Ctrl/middle-click", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { tabs, jobs, contents, open } = setup();
  contents.emit("before-mouse-event", {}, { type: "mouseDown", button: "middle", x: 1, y: 1 });
  open("clicked");
  const clicked = tabs.activeTab();
  assert.notEqual(clicked?.id, jobs.id, "user-initiated tab is selected");
  open("same-gesture");
  assert.equal(tabs.activeTab()?.id, clicked?.id, "a gesture is consumed by one popup");
  tabs.select(jobs.id);
  contents.emit("before-input-event", {}, { type: "keyDown", key: "Enter" });
  open("keyboard");
  assert.notEqual(tabs.activeTab()?.id, jobs.id);
});

test("a gesture older than the activation window does not foreground a popup", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const { tabs, jobs, contents, open } = setup();
  contents.emit("before-mouse-event", {}, { type: "mouseUp", button: "left", x: 1, y: 1 });
  t.mock.timers.tick(5_000);
  open("late");
  assert.equal(tabs.allTabs().length, 2);
  assert.equal(tabs.activeTab()?.id, jobs.id);
});

test("a saved link that leads on to another address is still where the tab came from", () => {
  const { tabs, jobs, contents, open } = setup();
  const seen = (tab: { id: string }) => tabs.trail(tab.id);
  contents.url = "https://hr.example/position/77";
  assert.equal(seen(jobs).at(-1), "https://jobs.example/apply");
  open("form");
  assert.deepEqual(seen(tabs.allTabs()[1]!).slice(-2), ["https://hr.example/position/77", "https://jobs.example/apply"]);
});
