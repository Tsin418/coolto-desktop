import assert from "node:assert/strict";
import test from "node:test";

import type { BrowserAgentController, BrowserAgentTab, BrowserWaitRequest } from
  "../src/browser/agent-control-types.js";
import { createBrowserNavigationTools } from "../src/tools/browser/browser-navigation-tools.js";
import { createBrowserTabTools } from "../src/tools/browser/browser-tab-tools.js";

const URL_ = "https://jobs.example/1";
const tab = (part: Partial<BrowserAgentTab>): BrowserAgentTab => ({
  id: "tab", title: "", url: null, isActive: true, isLoading: true,
  canGoBack: false, canGoForward: false, ...part,
});

function setup(settle: () => Promise<void> = async () => undefined) {
  let current = tab({});
  const waits: BrowserWaitRequest[] = [];
  const controller = {
    newTab: () => current, navigate: () => current, getActiveTab: () => current,
    waitFor: async (request: BrowserWaitRequest) => {
      waits.push(request);
      await settle();
      current = tab({ url: URL_, title: "岗位", isLoading: false });
      return { condition: request.kind, elapsedMs: 5, tab: current };
    },
  } as unknown as BrowserAgentController;
  const open = (name: string, args: unknown = { url: URL_ }, signal?: AbortSignal) =>
    [...createBrowserTabTools(controller), ...createBrowserNavigationTools(controller)]
      .find((tool) => tool.name === name)!.execute("call", args, signal);
  return { open, waits, blank: () => { current = tab({ isLoading: false }); } };
}

test("opening a page answers when it can be read, not while it is still blank", async () => {
  for (const name of ["browser_new_tab", "browser_navigate"]) {
    const { open, waits } = setup();
    const result = await open(name);
    assert.equal((result.details as BrowserAgentTab).url, URL_, name);
    assert.deepEqual(waits.map((wait) => wait.kind), ["load"], name);
  }
});

test("a page that never finishes is reported as still loading; an empty tab is not waited for", async () => {
  const slow = setup(async () => { throw new Error("等待浏览器条件超时（10000ms）"); });
  assert.equal(((await slow.open("browser_new_tab")).details as BrowserAgentTab).isLoading, true);
  const empty = setup();
  empty.blank();
  await empty.open("browser_new_tab", {});
  assert.equal(empty.waits.length, 0);
});

test("停止 during the wait stops the tool", async () => {
  const stop = new AbortController();
  const { open } = setup(async () => { stop.abort(); throw new Error("浏览器等待已取消"); });
  await assert.rejects(open("browser_navigate", { url: URL_ }, stop.signal));
});
