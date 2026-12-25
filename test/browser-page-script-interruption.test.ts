import assert from "node:assert/strict";
import { EventEmitter, getEventListeners } from "node:events";
import test from "node:test";

import { waitForBrowserCondition } from "../src/desktop/main/browser/browser-agent-wait.js";
import { dragAgentElement, performAgentKeypress } from "../src/desktop/main/browser/browser-agent-interactions.js";
import { probeCaptcha } from "../src/desktop/main/browser/browser-captcha-probe.js";
import { fillPageField, readClickTargetHint } from "../src/desktop/main/browser/browser-content-writer.js";
import { executeInSameOriginFrames } from "../src/desktop/main/browser/browser-frame-execution.js";

// Electron 43: a script in flight when its tab is closed, its renderer crashes, or its page
// is stuck in a loop never settles. Every call here must end instead of hanging the agent.
const BOUND = { timeout: 4000 };

class HungContents extends EventEmitter {
  destroyed = false;
  crashed = false;
  scripts: string[] = [];
  mainFrame: unknown;
  constructor(withFrame = false) {
    super();
    if (!withFrame) return;
    const main = {
      origin: "https://jobs.example", frameTreeNodeId: 1, isDestroyed: () => false,
      executeJavaScript: (script: string) => this.executeJavaScript(script),
      framesInSubtree: [] as unknown[],
    };
    main.framesInSubtree = [main];
    this.mainFrame = main;
  }
  executeJavaScript(script: string): Promise<unknown> {
    this.scripts.push(script);
    return new Promise(() => undefined);
  }
  isDestroyed() { return this.destroyed; }
  isCrashed() { return this.crashed; }
  isLoading() { return false; }
  isLoadingMainFrame() { return false; }
  close() { this.destroyed = true; this.emit("destroyed"); }
  crash() { this.crashed = true; this.emit("render-process-gone", {}, { reason: "crashed", exitCode: 1 }); }
}

for (const withFrame of [false, true]) {
  const where = withFrame ? "main frame" : "webContents";
  test(`${where} script rejects when the tab is destroyed mid-call`, BOUND, async () => {
    const contents = new HungContents(withFrame);
    const pending = executeInSameOriginFrames(contents as never, "1");
    setTimeout(() => contents.close(), 30);
    await assert.rejects(pending, /标签页已关闭/u);
  });

  test(`${where} script rejects when the renderer process goes away mid-call`, BOUND, async () => {
    const contents = new HungContents(withFrame);
    const pending = executeInSameOriginFrames(contents as never, "1");
    setTimeout(() => contents.crash(), 30);
    await assert.rejects(pending, /崩溃/u);
  });
}

test("a script ends at once when the page it runs in is replaced by another", BOUND, async () => {
  const contents = new HungContents(true);
  const pending = executeInSameOriginFrames(contents as never, "1");
  setTimeout(() => contents.emit("did-navigate"), 30);
  await assert.rejects(pending, /页面已经换了/u);
  assert.equal(contents.listenerCount("did-navigate"), 0);
});

test("a script that Electron keeps back until the page has loaded is not given up", BOUND, async () => {
  const contents = new HungContents();
  contents.isLoadingMainFrame = () => true;
  contents.executeJavaScript = () => new Promise((resolve) => { setTimeout(() => resolve("read"), 60); });
  const pending = executeInSameOriginFrames<string>(contents as never, "1");
  setTimeout(() => contents.emit("did-navigate"), 20);
  assert.equal((await pending)[0]?.value, "read");
});

test("waiting for a text goes on in the page that comes next", BOUND, async () => {
  const contents = new HungContents();
  const pending = waitForBrowserCondition(contents as never, { kind: "text", value: "完成", timeoutMs: 3000 });
  setTimeout(() => { contents.executeJavaScript = async () => true; contents.emit("did-navigate"); }, 30);
  assert.ok(await pending < 1000);
});

test("page script rejects when the run is aborted", BOUND, async () => {
  const contents = new HungContents(true);
  const ac = new AbortController();
  const pending = executeInSameOriginFrames(contents as never, "1", { signal: ac.signal });
  setTimeout(() => ac.abort(), 30);
  await assert.rejects(pending, /已取消/u);
  assert.equal(getEventListeners(ac.signal, "abort").length, 0);
});

test("page script rejects once its time cap elapses", BOUND, async () => {
  const contents = new HungContents(true);
  const started = Date.now();
  await assert.rejects(executeInSameOriginFrames(contents as never, "1", { timeoutMs: 80 }), /超时/u);
  assert.ok(Date.now() - started < 1500);
});

test("destroyed or crashed tabs reject without starting a script", BOUND, async () => {
  const closed = new HungContents(true);
  closed.destroyed = true;
  await assert.rejects(executeInSameOriginFrames(closed as never, "1"), /标签页已关闭/u);
  const crashed = new HungContents(false);
  crashed.crashed = true;
  await assert.rejects(executeInSameOriginFrames(crashed as never, "1"), /崩溃/u);
  assert.deepEqual([...closed.scripts, ...crashed.scripts], []);
});

test("wait_for ends when the tab closes during a hung poll", BOUND, async () => {
  const contents = new HungContents(true);
  const pending = waitForBrowserCondition(contents as never, { kind: "element", value: "#x", timeoutMs: 3000 });
  setTimeout(() => contents.close(), 30);
  await assert.rejects(pending, /等待期间浏览器标签页已关闭/u);
});

test("wait_for honours Stop during a hung poll", BOUND, async () => {
  const contents = new HungContents(true);
  const ac = new AbortController();
  const pending = waitForBrowserCondition(
    contents as never, { kind: "text", value: "never", timeoutMs: 3000 }, ac.signal,
  );
  setTimeout(() => ac.abort(), 30);
  await assert.rejects(pending, /浏览器等待已取消/u);
  assert.equal(getEventListeners(ac.signal, "abort").length, 0);
});

test("wait_for on a stuck page times out near its own limit", BOUND, async () => {
  const contents = new HungContents(true);
  const started = Date.now();
  await assert.rejects(
    waitForBrowserCondition(contents as never, { kind: "element", value: "#x", timeoutMs: 300 }),
    /等待浏览器条件超时（300ms）/u,
  );
  assert.ok(Date.now() - started < 2500, "a hung poll must not outlive the wait by more than a small margin");
});

test("direct page scripts in tools reject when the tab closes", BOUND, async () => {
  const calls: Array<(contents: never) => Promise<unknown>> = [
    (contents) => performAgentKeypress(contents, { key: "a", fillId: "f1" }),
    (contents) => dragAgentElement(contents, "f1", "f2"),
    (contents) => readClickTargetHint(contents, "f1"),
    (contents) => fillPageField(contents, "f1", "Ada"),
    (contents) => probeCaptcha(contents),
  ];
  for (const call of calls) {
    const contents = new HungContents();
    const pending = call(contents as never);
    setTimeout(() => contents.close(), 30);
    await assert.rejects(pending, /标签页已关闭/u);
  }
});
