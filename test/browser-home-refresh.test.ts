import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";

import { browserElectronStub } from "./support/browser-electron-stub.js";
import { isBrowserHomeUrl } from "../src/desktop/main/browser/browser-home-page.js";

/** Like Electron: the address of a page is only known once the page is there. */
class SlowContents extends EventEmitter {
  url = "";
  asked: string[] = [];
  readonly navigationHistory = { canGoBack: () => false, canGoForward: () => false, length: () => 1 };
  arrive(): void { this.url = this.asked.at(-1)!; this.emit("did-finish-load"); }
  isDestroyed(): boolean { return false; }
  getURL(): string { return this.url; }
  getTitle(): string { return ""; }
  isLoading(): boolean { return false; }
  loadURL(url: string): Promise<void> { this.asked.push(url); return Promise.resolve(); }
  setUserAgent(): void {}
  setWindowOpenHandler(): void {}
  setZoomFactor(): void {}
  getZoomFactor(): number { return 1; }
  focus(): void {}
}
class FakeView { readonly webContents = new SlowContents(); setBounds(): void {} setVisible(): void {} }
class FakeWindow extends EventEmitter {
  readonly webContents = new SlowContents();
  readonly contentView = { addChildView() {}, removeChildView() {} };
  isDestroyed(): boolean { return false; }
  getContentSize(): number[] { return [1000, 800]; }
}
const stub = browserElectronStub();
stub.WebContentsView = FakeView;
stub.BrowserWindow = FakeWindow;
Object.defineProperty(process.versions, "chrome", { value: "146.0.0.0", configurable: true });
const { BrowserTabManager } = await import("../src/desktop/main/browser/browser-tab-manager.js");
const { BrowserShortcutRouter } = await import("../src/desktop/main/browser/browser-shortcut-router.js");

test("a new tab shows the jobs that were found while its page was still loading", () => {
  let jobs = [] as Array<{ title: string; company: string; url: string }>;
  const tabs = new BrowserTabManager(new FakeWindow() as never, () => undefined, {
    locale: () => "zh-CN", theme: () => "light", homeTask: () => null, homeJobs: () => jobs,
  }, new BrowserShortcutRouter({} as never));
  const contents = tabs.newTab().view.webContents as unknown as SlowContents;
  jobs = [{ title: "前端工程师", company: "星河科技", url: "https://jobs.example/1" }];
  tabs.refreshHomeTask();
  assert.equal(contents.asked.length, 1, "the page is not there yet");
  contents.arrive();
  assert.equal(contents.asked.length, 2);
  assert.match(decodeURIComponent(contents.asked[1]!), /前端工程师/u);
  contents.arrive();
  assert.equal(contents.asked.length, 2, "nothing new, nothing loaded");
  assert.equal(isBrowserHomeUrl(contents.url, "another tab"), false);
});
