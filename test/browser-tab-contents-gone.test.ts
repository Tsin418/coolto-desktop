import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { register } from "node:module";
import test from "node:test";

// Fakes that follow Electron 43: a destroyed WebContents throws on every call, the
// WebContentsView drops its `webContents` reference, a page's own window.close()
// destroys the contents at once, while destroy()/close() from the host finish a task later.
class FakeContents extends EventEmitter {
  url = "";
  title = "";
  readonly loads: string[] = [];
  #destroyed = false;
  readonly navigationHistory = {
    canGoBack: () => this.#alive() && false,
    canGoForward: () => this.#alive() && false,
    length: () => 1,
  };
  isDestroyed(): boolean { return this.#destroyed; }
  getURL(): string { this.#alive(); return this.url; }
  getTitle(): string { this.#alive(); return this.title; }
  isLoading(): boolean { return this.#alive() && false; }
  loadURL(url: string): Promise<void> {
    this.#alive();
    this.loads.push(url);
    this.url = url;
    return Promise.resolve();
  }
  loadFile(): Promise<void> { return Promise.resolve(); }
  setUserAgent(): void { this.#alive(); }
  setWindowOpenHandler(): void { this.#alive(); }
  setZoomFactor(): void { this.#alive(); }
  getZoomFactor(): number { return 1; }
  focus(): void { this.#alive(); }
  isFocused(): boolean { return false; }
  send(): void { this.#alive(); }
  stop(): void { this.#alive(); }
  reload(): void { this.#alive(); }
  stopFindInPage(): void { this.#alive(); }
  destroy(): void { this.#alive(); setImmediate(() => this.pageClosedItself()); }
  close(): void { this.destroy(); }
  /** What Electron does when the page calls window.close(). */
  pageClosedItself(): void {
    if (this.#destroyed) return;
    this.#destroyed = true;
    this.emit("destroyed");
  }
  #alive(): true {
    if (this.#destroyed) throw new TypeError("Object has been destroyed");
    return true;
  }
}

class FakeView {
  readonly contents = new FakeContents();
  visible = true;
  get webContents(): FakeContents | undefined {
    return this.contents.isDestroyed() ? undefined : this.contents;
  }
  setBounds(): void {}
  setVisible(visible: boolean): void { this.visible = visible; }
  setBackgroundColor(): void {}
}

class FakeWindow extends EventEmitter {
  readonly webContents = new FakeContents();
  readonly children: FakeView[] = [];
  readonly closeErrors: unknown[] = [];
  closeCalls = 0;
  #destroyed = false;
  readonly contentView = {
    addChildView: (view: FakeView) => { this.#alive(); this.children.push(view); },
    removeChildView: (view: FakeView) => {
      this.#alive();
      this.children.splice(this.children.indexOf(view) >>> 0, 1);
    },
  };
  isDestroyed(): boolean { return this.#destroyed; }
  getContentSize(): number[] { this.#alive(); return [1000, 800]; }
  isMaximized(): boolean { return false; }
  show(): void {}
  focus(): void {}
  close(): void {
    this.closeCalls += 1;
    setImmediate(() => this.destroy());
  }
  destroy(): void {
    if (this.#destroyed) return;
    this.#destroyed = true;
    try { this.emit("closed"); } catch (error) { this.closeErrors.push(error); }
  }
  #alive(): void { if (this.#destroyed) throw new TypeError("Object has been destroyed"); }
}

const fakeSession = { setPermissionCheckHandler() {}, setPermissionRequestHandler() {} };
(globalThis as Record<string, unknown>).__cooltoBrowserTabStub = {
  app: { isPackaged: false },
  BrowserWindow: FakeWindow,
  WebContentsView: FakeView,
  session: { fromPartition: () => fakeSession },
  Menu: { buildFromTemplate: () => ({ popup() {} }) },
  clipboard: { writeText() {} },
  screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1920, height: 1040 }, workArea: { width: 1920, height: 1040 } }) },
};
(globalThis as Record<string, unknown>).__dirname = "/coolto/out/main";
Object.defineProperty(process.versions, "chrome", { value: "146.0.0.0", configurable: true });
const stubSource = "export const { app, BrowserWindow, WebContentsView, session, Menu, clipboard, screen } = globalThis.__cooltoBrowserTabStub;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { BrowserTabManager } = await import("../src/desktop/main/browser/browser-tab-manager.js");
const { BrowserWindowHost } = await import("../src/desktop/main/browser/browser-window-host.js");
const { BrowserShortcutRouter } = await import("../src/desktop/main/browser/browser-shortcut-router.js");
const { browserErrorTitle } = await import("../src/desktop/main/browser/browser-error-page.js");
const { BrowserHomeJobs } = await import("../src/desktop/main/browser/browser-home-jobs.js");
type Tab = ReturnType<InstanceType<typeof BrowserTabManager>["newTab"]>;

const presentation = { locale: () => "en-US" as const, theme: () => "light" as const, homeTask: () => null };
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
const viewOf = (tab: Tab) => tab.view as unknown as FakeView;
const contentsOf = (tab: Tab) => viewOf(tab).contents;

function manager(window = new FakeWindow()) {
  const router = new BrowserShortcutRouter({} as never);
  const tabs = new BrowserTabManager(window as never, () => undefined, presentation, router);
  return { tabs, window };
}

test("a tab whose page calls window.close() leaves the strip and its neighbour takes over", async () => {
  const { tabs, window } = manager();
  const opener = tabs.newTab("https://jobs.example/list");
  const popup = tabs.newTab("https://jobs.example/apply");
  assert.equal(tabs.activeTab()?.id, popup.id);
  contentsOf(popup).pageClosedItself();
  assert.deepEqual(tabs.allTabs().map((tab) => tab.id), [opener.id]);
  assert.equal(tabs.activeTab()?.id, opener.id);
  assert.equal(viewOf(opener).visible, true);
  assert.equal(window.children.includes(viewOf(popup)), false);
  assert.doesNotThrow(() => tabs.shellState());
  assert.equal(tabs.browserState().currentUrl, "https://jobs.example/list");
  assert.doesNotThrow(() => popup.getState(), "a stale reference to the closed tab stays readable");
  assert.doesNotThrow(() => tabs.closeTab(popup.id));
  await tick();
  assert.equal(window.closeCalls, 0);
});

test("the last tab closing itself closes the window like a user closing it", async () => {
  const { tabs, window } = manager();
  const only = tabs.newTab("https://jobs.example/apply");
  contentsOf(only).pageClosedItself();
  assert.equal(tabs.hasTabs(), false);
  assert.equal(window.closeCalls, 1);
  await tick();
  assert.equal(window.isDestroyed(), true);
  assert.deepEqual(window.closeErrors, []);
});

test("closing the window after a tab closed itself reports idle and destroys the other tab", async () => {
  let idle = 0;
  const host = new BrowserWindowHost(
    { theme: "light", locale: "en-US" } as never, () => undefined, () => { idle += 1; },
    { homeTask: () => null, openTask: () => undefined, homeJobs: new BrowserHomeJobs() },
  );
  host.open();
  const tabs = host.requireTabs();
  host.ensureFirstTab("https://jobs.example/closer");
  const dead = tabs.activeTab()!;
  const live = tabs.newTab("https://jobs.example/live");
  contentsOf(dead).pageClosedItself();
  assert.deepEqual(tabs.allTabs().map((tab) => tab.id), [live.id]);
  assert.doesNotThrow(() => host.getState());
  const window = host.window as unknown as FakeWindow;
  window.close();
  await tick();
  await tick();
  assert.deepEqual(window.closeErrors, []);
  assert.equal(idle, 1);
  assert.equal(host.tabs, undefined);
  assert.equal(contentsOf(live).isDestroyed(), true);
});

test("a crashed tab shows the error page and its retry reloads the lost page", () => {
  const { tabs } = manager();
  const tab = tabs.newTab("https://jobs.example/apply?step=2");
  const contents = contentsOf(tab);
  contents.title = "Apply";
  contents.emit("render-process-gone", {}, { reason: "crashed", exitCode: -1073741819 });
  const state = tab.getState();
  assert.equal(state.loadPhase, "failed");
  assert.equal(state.failure?.url, "https://jobs.example/apply?step=2");
  assert.equal(state.title, browserErrorTitle("en-US"));
  assert.equal(state.url, "https://jobs.example/apply?step=2");
  const page = contents.url;
  assert.match(page, /^data:text\/html;charset=utf-8,.*#coolto-browser-error:/u);
  const html = decodeURIComponent(page.slice(page.indexOf(",") + 1, page.indexOf("#coolto-browser-error")));
  assert.match(html, /href="https:\/\/jobs\.example\/apply\?step=2"/u);
  tab.reload();
  assert.equal(contents.loads.at(-1), "https://jobs.example/apply?step=2");
  assert.equal(tab.getState().failure, null);
});

test("a crashed new-tab page is redrawn instead of reported as a failed site", () => {
  const { tabs } = manager();
  const tab = tabs.newTab();
  const contents = contentsOf(tab);
  const home = contents.url;
  contents.emit("render-process-gone", {}, { reason: "oom", exitCode: -536870904 });
  assert.equal(tab.getState().failure, null);
  assert.equal(contents.loads.length, 2);
  assert.equal(contents.loads.at(-1), home);
});

test("a renderer that exits cleanly is not reported as a crash", () => {
  const { tabs } = manager();
  const tab = tabs.newTab("https://jobs.example/apply");
  const contents = contentsOf(tab);
  const loads = contents.loads.length;
  contents.emit("render-process-gone", {}, { reason: "clean-exit", exitCode: 0 });
  assert.equal(tab.getState().failure, null);
  assert.equal(contents.loads.length, loads);
});

// Back showed the source of the error page in the address bar, and Reload only drew it again.
test("going back to a page that failed shows its address again, and reload retries it", () => {
  const { tabs } = manager();
  const tab = tabs.newTab("https://jobs.example/gone");
  const contents = contentsOf(tab);
  const arrive = (url: string) => {
    contents.url = url;
    contents.emit("did-start-navigation", { url, isMainFrame: true, isSameDocument: false });
    contents.emit("did-navigate", {}, url);
    contents.emit("did-stop-loading");
  };
  contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://jobs.example/gone", true);
  const errorPage = contents.url;
  arrive(errorPage);
  arrive("https://jobs.example/list");
  assert.equal(tab.getState().failure, null);
  arrive(errorPage);
  const state = tab.getState();
  assert.equal(state.url, "https://jobs.example/gone");
  assert.equal(state.title, browserErrorTitle("en-US"));
  assert.equal(state.failure?.code, -105);
  assert.equal(state.loadPhase, "failed");
  tab.reload();
  assert.equal(contents.loads.at(-1), "https://jobs.example/gone");
});

// Two failures in a row: Back drew the first error page, but the address bar and Reload kept the second address.
test("going back from one failed page to an earlier one takes its address along", () => {
  const { tabs } = manager();
  const tab = tabs.newTab("https://jobs.example/first");
  const contents = contentsOf(tab);
  const arrive = (url: string) => {
    contents.url = url;
    contents.emit("did-start-navigation", { url, isMainFrame: true, isSameDocument: false });
    contents.emit("did-navigate", {}, url);
    contents.emit("did-stop-loading");
  };
  const fail = (url: string) => {
    contents.emit("did-start-navigation", { url, isMainFrame: true, isSameDocument: false });
    contents.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", url, true);
    const page = contents.url;
    arrive(page);
    return page;
  };
  const first = fail("https://jobs.example/first");
  const second = fail("https://jobs.example/second");
  assert.equal(tab.getState().url, "https://jobs.example/second");
  arrive(first);
  assert.equal(tab.getState().url, "https://jobs.example/first");
  tab.reload();
  assert.equal(contents.loads.at(-1), "https://jobs.example/first");
  arrive(second);
  assert.equal(tab.getState().url, "https://jobs.example/second");
});
