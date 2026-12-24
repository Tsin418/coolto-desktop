import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { register } from "node:module";
import { tmpdir } from "node:os";
import test from "node:test";

import type { BrowserFieldWriteRecord, ReviewOutcome } from "../src/browser/types.js";

// The manager runs for real; only Electron and the BrowserWindowHost (window + tab
// views) are replaced, mirroring what the host does: open() creates the window and
// its tab manager synchronously, the shell renderer reports ready later, and a
// closed window destroys every tab before the host's onClosed callback runs.
(globalThis as Record<string, unknown>).__cooltoBrowserManagerStub = {
  app: { getPath: () => tmpdir(), isPackaged: false, on: () => undefined },
  session: { fromPartition: () => Object.assign(new EventEmitter(), {
    setPermissionCheckHandler: () => undefined,
    setPermissionRequestHandler: () => undefined,
  }) },
};
const names = ["app", "session", "BrowserWindow", "WebContentsView", "dialog", "clipboard", "Menu",
  "shell", "nativeTheme", "screen", "ipcMain", "webContents", "nativeImage", "net", "protocol"];
const stubSource = `const stub = globalThis.__cooltoBrowserManagerStub;\n${names.map((name) =>
  `export const ${name} = stub.${name} ?? {};`).join("\n")}`;
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { BrowserWindowHost } = await import("../src/desktop/main/browser/browser-window-host.js");
const { BrowserFillLog } = await import("../src/desktop/main/browser/browser-fill-log.js");
const { BrowserWindowManager } = await import("../src/desktop/main/browser/browser-window-manager.js");

let seq = 0;
class FakeTabs {
  readonly list: FakeTab[] = [];
  active: FakeTab | undefined;
  public constructor(private readonly layoutChanged: () => void) {}
  newTab(url?: string, displayUrl?: string, hostInternal = false): FakeTab {
    const tab = new FakeTab(url ?? "", displayUrl, hostInternal);
    this.list.push(tab);
    this.active = tab;
    return tab;
  }
  select(id: string): void { this.active = this.tab(id) ?? this.active; }
  closeTab(id: string): void {
    const tab = this.tab(id);
    if (!tab) return;
    this.list.splice(this.list.indexOf(tab), 1);
    tab.view.webContents.destroyed = true;
    if (this.active === tab) this.active = this.list.at(-1);
    this.layoutChanged();
  }
  destroyAll(): void { for (const tab of this.list.splice(0)) tab.view.webContents.destroyed = true; }
  hasTabs(): boolean { return this.list.length > 0; }
  allTabs(): readonly FakeTab[] { return this.list; }
  tab(id: string): FakeTab | undefined { return this.list.find((tab) => tab.id === id); }
  activeTab(): FakeTab | undefined { return this.active; }
  refreshInternalPresentation(): void {}
  refreshHomeTask(): void {}
}

class FakeTab {
  readonly id = `tab-${++seq}`;
  readonly view: { webContents: ReturnType<typeof fakeContents> };
  public constructor(readonly url: string, readonly displayUrl?: string, readonly hostInternal = false) {
    this.view = { webContents: fakeContents(url) };
  }
}

function fakeContents(url: string) {
  return {
    destroyed: false,
    polls: 0,
    getURL() { return url; },
    isDestroyed() { return this.destroyed; },
    insertCSS: async () => "css-key",
    removeInsertedCSS: async () => undefined,
    async executeJavaScriptInIsolatedWorld(_world: number, sources: Array<{ code: string }>) {
      const code = sources[0]!.code;
      if (code.includes("const RECORDS =")) return { ok: true, injectedCount: 1 };
      if (code.includes("typeof state.cleanup")) return { ok: true };
      this.polls += 1;
      return { decisions: {}, globalAction: null };
    },
  };
}

type HostInternals = { onClosed: () => void; onLayoutChange: () => void };
const windows = new WeakMap<object, FakeTabs>();
const host = BrowserWindowHost.prototype as unknown as Record<string, unknown>;
Object.defineProperty(host, "isOpen", { configurable: true, get() { return windows.has(this); } });
Object.defineProperty(host, "tabs", { configurable: true, get() { return windows.get(this); } });
Object.defineProperty(host, "window", { configurable: true, get: () => undefined });
Object.assign(host, {
  open(this: HostInternals) { windows.set(this, new FakeTabs(() => this.onLayoutChange())); },
  close(this: HostInternals) {
    const tabs = windows.get(this);
    if (!tabs) return;
    tabs.destroyAll();
    windows.delete(this);
    this.onClosed();
  },
  ensureFirstTab(this: object, url?: string, displayUrl?: string, hostInternal = false) {
    const tabs = windows.get(this);
    if (!tabs || tabs.hasTabs()) return false;
    tabs.newTab(url, displayUrl, hostInternal);
    return true;
  },
  focus() {},
  getState(this: object) { return { isOpen: windows.has(this) }; },
  shellState: () => ({}),
  dispose(this: object) { windows.get(this)?.destroyAll(); windows.delete(this); },
});

// The page operator records writes after running page scripts; seed its log directly.
let fillLog: BrowserFieldWriteRecord[] = [];
Object.defineProperty(BrowserFillLog.prototype, "hasEntries", {
  configurable: true, get: () => fillLog.length > 0,
});
Object.assign(BrowserFillLog.prototype, {
  list: () => structuredClone(fillLog),
  clear: () => { fillLog = []; },
});

function createManager() {
  const progress: Array<{ count: number; reviewing: boolean }> = [];
  const outcomes: ReviewOutcome[] = [];
  const states: Array<{ isOpen: boolean }> = [];
  const noop = () => undefined;
  const manager = new BrowserWindowManager({
    emitState: (state) => states.push({ isOpen: state.isOpen }),
    emitShellState: noop,
    emitFillProgress: (list, reviewing) => progress.push({ count: list.length, reviewing }),
    emitReviewDecision: noop,
    emitReviewComplete: (outcome) => outcomes.push(outcome),
    emitCaptchaDetected: noop,
    openAgentTask: noop,
    openPageInApp: noop,
    requestInApp: noop,
  });
  const tabs = () => manager.tabs as unknown as FakeTabs;
  return { manager, progress, outcomes, states, tabs };
}

async function startReview(h: ReturnType<typeof createManager>): Promise<FakeTab> {
  h.manager.open({ url: "https://jobs.example/apply" });
  h.manager.onShellReady("zh-CN");
  const reviewed = h.tabs().activeTab()!;
  const operator = h.manager.pageOperator;
  operator.grantWriteAccess("fill the application");
  fillLog = [{ fillId: "fill-name", elementType: "input", label: "Name",
    valueBefore: "", valueAfter: "Alice", writtenAt: "2026-12-10T00:00:00.000Z" }];
  operator.enterReview();
  await waitFor(() => reviewed.view.webContents.polls > 0);
  assert.deepEqual(h.progress, [{ count: 1, reviewing: true }]);
  return reviewed;
}

const ABORTED: ReviewOutcome = { action: "mixed", acceptedCount: 0, rejectedCount: 0 };

test("closing the browser window mid-review clears the card and revokes write access", async () => {
  const h = createManager();
  try {
    await startReview(h);
    h.manager.close();
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.deepEqual(h.progress.at(-1), { count: 0, reviewing: false });
    assert.deepEqual(h.outcomes, [ABORTED]);
    assert.equal(h.manager.pageOperator.isWriteAccessGranted(), false);
    assert.equal(h.manager.pageOperator.isReviewing(), false);
    assert.deepEqual(fillLog, []);
    assert.equal(h.states.at(-1)?.isOpen, false);
  } finally {
    h.manager.dispose();
  }
});

test("closing the reviewed tab clears the card with an outcome", async () => {
  const h = createManager();
  try {
    const reviewed = await startReview(h);
    h.tabs().newTab("https://example.com/other");
    h.tabs().closeTab(reviewed.id);
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.deepEqual(h.progress.at(-1), { count: 0, reviewing: false });
    assert.deepEqual(h.outcomes, [ABORTED]);
    assert.equal(h.manager.pageOperator.isWriteAccessGranted(), false);
    assert.equal(h.manager.pageOperator.isReviewing(), false);
  } finally {
    h.manager.dispose();
  }
});

test("a page the user still has to submit is shown in the tab where it was filled in", () => {
  const h = createManager();
  try {
    const url = "https://jobs.example/apply";
    h.manager.open({ url });
    h.manager.onShellReady("zh-CN");
    const filled = h.tabs().list[0]!;
    h.tabs().newTab("https://example.com/other");
    h.manager.open({ url, tabId: filled.id });
    assert.equal(h.tabs().active, filled);
    assert.equal(h.tabs().list.length, 2, "no second, empty form");
    h.tabs().closeTab(filled.id);
    h.manager.open({ url, tabId: filled.id });
    assert.equal(h.tabs().active!.url, url, "a closed tab is opened again");
    assert.equal(h.tabs().list.length, 2);
  } finally {
    h.manager.dispose();
  }
});

test("links opened before the browser shell is ready all become tabs, in order", () => {
  const h = createManager();
  try {
    h.manager.open({ url: "https://jobs.example/a" });
    h.manager.open({ url: "https://jobs.example/b" });
    h.manager.open();
    h.manager.onShellReady("zh-CN");
    assert.deepEqual(h.tabs().allTabs().map((tab) => tab.url),
      ["https://jobs.example/a", "https://jobs.example/b"]);
    assert.equal(h.tabs().activeTab()?.url, "https://jobs.example/b");
    h.manager.onShellReady("zh-CN");
    assert.equal(h.tabs().allTabs().length, 2, "a shell reload does not reopen the links");
    h.manager.open({ url: "https://jobs.example/c" });
    assert.equal(h.tabs().allTabs().at(-1)?.url, "https://jobs.example/c");
  } finally {
    h.manager.dispose();
  }
});

test("a window closed before its shell is ready drops the links queued for it", () => {
  const h = createManager();
  try {
    h.manager.open({ url: "https://jobs.example/stale" });
    h.manager.close();
    h.manager.open({ url: "https://jobs.example/fresh" });
    h.manager.onShellReady("zh-CN");
    assert.deepEqual(h.tabs().allTabs().map((tab) => tab.url), ["https://jobs.example/fresh"]);
  } finally {
    h.manager.dispose();
  }
});

test("the onboarding demo keeps its display address and host-internal flag", () => {
  const h = createManager();
  try {
    h.manager.openOnboardingDemo("data:text/html,demo", "light");
    h.manager.open({ url: "https://jobs.example/after" });
    h.manager.onShellReady("zh-CN");
    const [demo, after] = h.tabs().allTabs();
    assert.equal(demo?.displayUrl, "coolto://onboarding/example-application");
    assert.equal(demo?.hostInternal, true);
    assert.equal(after?.displayUrl, undefined);
    assert.equal(after?.hostInternal, false);
    h.manager.openOnboardingDemo("data:text/html,again", "dark");
    const again = h.tabs().activeTab();
    assert.equal(again?.displayUrl, "coolto://onboarding/example-application");
    assert.equal(again?.hostInternal, true);
  } finally {
    h.manager.dispose();
  }
});

test("closing the browser window also ends the wait for a form, which another window must not take up", () => {
  const h = createManager();
  try {
    let ended = 0;
    const { closed } = h.manager.forms;
    h.manager.forms.closed = () => { ended += 1; closed.call(h.manager.forms); };
    h.manager.open({ url: "https://jobs.example/apply" });
    h.manager.onShellReady("zh-CN");
    h.manager.close();
    assert.equal(ended, 1);
  } finally {
    h.manager.dispose();
  }
});

async function waitFor(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + 2_000;
  while (!predicate()) {
    if (Date.now() > deadline) assert.fail("timed out waiting for the review overlay");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
