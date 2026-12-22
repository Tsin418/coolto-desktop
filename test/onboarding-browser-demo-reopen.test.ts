import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { browserElectronStub } from "./support/browser-electron-stub.js";

const userData = await mkdtemp(join(tmpdir(), "coolto-tour-"));
test.after(() => rm(userData, { recursive: true, force: true }));
Object.assign(browserElectronStub(), { app: { isPackaged: false, on() {}, getPath: () => userData } });
const { OnboardingBrowserDemo } = await import("../src/desktop/main/onboarding/onboarding-browser-demo.js");

const DEMO_URL = "coolto://onboarding/example-application";
const REVIEWING = "上一批写入正等待用户在页内 Overlay 上逐项审核，暂不接受新的写入。请等待 browser:review-complete 事件后再决定下一步。";
interface Tab { id: string; url: string | null; title: string; }

/** A browser window and page operator that keep the real rules: one grant, one review at a time. */
function setup() {
  let sequence = 0;
  const tabs: Tab[] = [];
  const log: string[] = [];
  const state = { active: "", granted: null as string | null, reviewing: false, open: false, pageLoads: true, fields: true };
  const add = (url: string | null, title: string): string => {
    const tab = { id: `tab-${++sequence}`, url, title };
    tabs.push(tab); state.active = tab.id; state.open = true;
    return tab.id;
  };
  const close = () => { tabs.splice(0); state.open = false; };
  const manager = {
    allTabs: () => tabs.map((tab) => ({ id: tab.id, getState: () => ({ ...tab, isLoading: false }) })),
    select: (id: string) => { state.active = id; },
    closeTab: (id: string) => {
      const index = tabs.findIndex((tab) => tab.id === id);
      if (index < 0) return;
      tabs.splice(index, 1); log.push(`close:${id}`);
      if (state.active === id) state.active = tabs.at(-1)?.id ?? "";
      if (!tabs.length) close();
    },
  };
  const browser = {
    get tabs() { return state.open ? manager : undefined; },
    getState: () => ({ isOpen: state.open }),
    openOnboardingDemo: () => {
      if (state.pageLoads) add(DEMO_URL, "Coolto 示例申请"); else add(null, "加载中…");
    },
    close,
  };
  const field = (label: string) => ({ fillId: `${state.active}-${label}`, label });
  const requireAccess = () => {
    if (state.reviewing) throw new Error(REVIEWING);
    if (state.granted !== state.active) throw new Error("当前活跃标签不是获得写权限的标签。");
  };
  const operator = {
    isReviewing: () => state.reviewing,
    grantedTabId: () => state.granted,
    grantWriteAccess: () => { state.granted = state.active; },
    revokeWriteAccess: (cause: string) => {
      log.push(`revoke:${cause}`); state.granted = null; state.reviewing = false;
    },
    tagElements: async () => {
      requireAccess();
      return state.fields ? ["姓名", "简历联系邮箱", "所在地", "测试简历"].map(field) : [];
    },
    fillField: async () => { requireAccess(); },
    uploadFile: async () => { requireAccess(); return { cancelled: false }; },
    enterReview: () => { requireAccess(); state.reviewing = true; log.push(`review:${state.active}`); },
  };
  const demo = new OnboardingBrowserDemo("http://127.0.0.1:9", "owner", browser as never, operator as never);
  return { demo, tabs, state, log, add };
}

test("reopening during a review ends it and leaves one freshly filled test page", async () => {
  const h = setup();
  await h.demo.openAndFill("light");
  for (let click = 0; click < 3; click += 1) await h.demo.openAndFill("light");
  assert.equal(h.tabs.length, 1, "one tab, however often the user clicks");
  assert.equal(h.state.reviewing, true);
  assert.equal(h.state.granted, h.tabs[0]!.id);
  // The old review ends before its page is taken away.
  assert.ok(h.log.findIndex((entry) => entry.startsWith("revoke:")) < h.log.indexOf("close:tab-1"));
  assert.equal(h.log.at(-1), `review:${h.tabs[0]!.id}`);
});

test("the user's own tabs stay when the test page is replaced", async () => {
  const h = setup();
  const own = h.add("https://jobs.example/", "Jobs");
  await h.demo.openAndFill("light");
  await h.demo.openAndFill("light");
  assert.equal(h.tabs.length, 2);
  assert.equal(h.tabs[0]!.id, own);
});

test("a review waiting on another page is neither ended nor accepted by the tour", async () => {
  const h = setup();
  const own = h.add("https://jobs.example/apply", "Apply");
  Object.assign(h.state, { granted: own, reviewing: true });
  await assert.rejects(h.demo.openAndFill("light"), (error: Error) => {
    assert.match(error.message, /等待你审核/u);
    assert.doesNotMatch(error.message, /Overlay|browser:/u);
    return true;
  });
  assert.deepEqual(h.tabs.map((tab) => tab.id), [own]);
  assert.equal(h.state.reviewing, true);
  assert.equal(h.state.granted, own);
});

test("a page that cannot be filled is closed and reported in plain words", async () => {
  const h = setup();
  const own = h.add("https://jobs.example/", "Jobs");
  h.state.fields = false;
  await assert.rejects(h.demo.openAndFill("light"), (error: Error) =>
    error.message === "测试页面没有准备好，请点击“重新打开测试页面”再试一次。");
  assert.deepEqual(h.tabs.map((tab) => tab.id), [own]);
  assert.equal(h.state.granted, null);
});

test("a page that never loads leaves neither a blank tab nor an empty window", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const h = setup();
  h.state.pageLoads = false;
  let failure: Error | undefined;
  void h.demo.openAndFill("light").catch((error: Error) => { failure = error; });
  for (let step = 0; step < 5_000 && !failure; step += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    if (h.tabs.length) t.mock.timers.tick(100);
  }
  assert.match(failure?.message ?? "still waiting", /测试页面没有准备好/u);
  assert.deepEqual(h.tabs, []);
  assert.equal(h.state.open, false);
});

test("two quick clicks share one attempt", async () => {
  const h = setup();
  await Promise.all([h.demo.openAndFill("light"), h.demo.openAndFill("light")]);
  assert.equal(h.tabs.length, 1);
  assert.equal(h.log.filter((entry) => entry.startsWith("review:")).length, 1);
});
