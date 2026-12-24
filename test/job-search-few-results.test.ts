import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { reactive } from "vue";

import type { FoundJobView, JobSearchResult } from "../src/desktop/shared/types.js";
import { loadComponent, mountSfc, registerSfc, settle, type FakeNode } from "./support/tracker-sfc.js";

const shared = new URL("../src/desktop/shared/", import.meta.url);
registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@desktop/")
    ? new URL(`${specifier.slice("@desktop/".length)}.ts`, shared).href : specifier, context),
});
// A computed path: the Node type check does not know the renderer's modules that use its aliases.
const { whyNoneShown, clearConditions } = await import(
  new URL("../src/desktop/renderer/src/find-jobs/job-list-filter.ts", import.meta.url).href);
registerSfc(["JobSearchResults", "SearchHelp", "FilteredOut", "JobSourceStatus"]);

const job = (id: string, more: Partial<FoundJobView> = {}): FoundJobView => ({
  id, title: "产品经理", company: "青禾", location: "上海", remote: false, pay: "8–12K/月", sourceId: "tencent", sourceName: "腾讯招聘",
  alsoOn: [], updatedAt: null, closesAt: null, url: `https://example.com/${id}`, notice: null,
  unsureOfPlace: false, isNew: false, dismissed: false, jdId: null, applied: false, viewed: false, years: null, match: null, ...more,
});
const source = (id: string, state: "done" | "failed") => ({
  id, name: id, home: "https://example.com/", moreUrl: null, state, kept: 0, read: 0, total: null,
  message: state === "failed" ? "太久没有回应，请稍后再试" : null, readAt: null,
});
const FILTER = { updated: "any", years: "any", pay: "any", source: "", dismissed: false } as const;

async function page(jobs: FoundJobView[], shown: FoundJobView[], more: { filter?: object; sources?: unknown[] } = {}) {
  const filter = reactive({ ...FILTER, ...more.filter });
  const events: unknown[] = [];
  const result = { query: { keyword: "产品经理", city: "上海", kind: "social" }, sources: more.sources ?? [source("tencent", "done")], jobs, done: true, elsewhere: 0 };
  const mounted = mountSfc(await loadComponent("JobSearchResults", "find-jobs"), {
    result: result as JobSearchResult, jobs: shown, hidden: 0, searching: false, error: undefined, selectedId: undefined,
    picked: new Set(), filter, onChange: (change: unknown) => events.push(change), onAgain: () => events.push("again"),
  });
  await settle();
  const press = (label: string) => mounted.root.byTag("button").find((button: FakeNode) => button.text.trim() === label)!.props.onClick();
  return { ...mounted, filter, events, press, text: () => mounted.root.text };
}

test("nothing found says for which words, and offers another search", async () => {
  const view = await page([], []);
  assert.match(view.text(), /没有和“产品经理”对得上的岗位/u);
  view.press("不限城市再搜");
  assert.deepEqual(view.events, [{ city: "" }]);
  view.unmount();
});

test("everything under the minimum pay says so, and one click lifts only that", async () => {
  const jobs = [job("1"), job("2")];
  const view = await page(jobs, [], { filter: { pay: "CNY:30000", updated: "30" } });
  assert.match(view.text(), /2 个岗位都低于你选的最低薪资/u);
  view.press("不限薪资");
  assert.deepEqual([view.filter.pay, view.filter.updated], ["any", "30"]);
  view.unmount();
  assert.deepEqual(whyNoneShown(jobs.map((item) => ({ ...item, dismissed: true })), { ...FILTER }), { putAway: true, conditions: [] });
  const both = { ...FILTER, pay: "CNY:30000", years: "1" as const };
  const { conditions } = whyNoneShown([job("1", { years: 5 })], both);
  assert.deepEqual(conditions, ["years", "pay"]);
  clearConditions(both, conditions);
  assert.deepEqual(both, FILTER);
});

test("a list of jobs that were all applied for says so above it, however long", async () => {
  const jobs = Array.from({ length: 8 }, (_, index) => job(String(index), { applied: true }));
  const view = await page(jobs, jobs);
  assert.match(view.text(), /8 个岗位你都投过了/u);
  view.press("改搜校招 / 实习");
  assert.equal(view.events.length, 1);
  view.unmount();
});

test("few results with a source that was not read say so and offer to ask again", async () => {
  const view = await page([], [], { sources: [source("tencent", "done"), source("baidu", "failed")] });
  assert.match(view.text(), /有 1 个来源没读到/u);
  assert.doesNotMatch(view.text(), /对得上的岗位/u);
  view.press("重试");
  assert.deepEqual(view.events, ["again"]);
  view.unmount();
});
