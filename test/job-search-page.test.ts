import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

import type { DesktopApi, FoundJobView, JobSearchQuery, JobSearchResult, JobSearchState } from "../src/desktop/shared/types.js";
import { shownJobs } from "../src/desktop/renderer/src/find-jobs/job-list-filter.js";
import { placeLabel, sourceStateLabel, updatedLabel } from "../src/desktop/renderer/src/find-jobs/found-job-labels.js";
import { useFollowedCompanies } from "../src/desktop/renderer/src/find-jobs/use-followed-companies.js";
import { useFoundJobActions } from "../src/desktop/renderer/src/find-jobs/use-found-job-actions.js";
import { createSaveRun } from "../src/desktop/renderer/src/find-jobs/save-run.js";
import { sourceTrouble } from "../src/desktop/renderer/src/find-jobs/source-trouble.js";
import { setLocale } from "../src/desktop/renderer/src/i18n/locale.js";
import { useJobSearch } from "../src/desktop/renderer/src/find-jobs/use-job-search.js";

const NOW = Date.parse("2026-12-24T12:00:00");
const job = (id: string, more: Partial<FoundJobView> = {}): FoundJobView => ({
  id, title: "产品经理", company: "青禾", location: "上海", remote: false, pay: null, sourceId: "tencent", sourceName: "腾讯招聘",
  alsoOn: [], updatedAt: "2026-12-23T00:00:00Z", closesAt: null, url: `https://example.com/${id}`, notice: null,
  unsureOfPlace: false, isNew: false, dismissed: false, jdId: null, applied: false, viewed: false, years: null, match: null, ...more,
});
const result = (query: JobSearchQuery, jobs: FoundJobView[], done = true): JobSearchResult => ({ query, sources: [], jobs, done, elsewhere: 0 });
const STATE: JobSearchState = {
  lastQuery: null, companies: [], companyFilter: { keyword: "", city: "" }, knownCompanies: [], knownCompaniesCheckedOn: "2026-12-24",
  watch: true, checking: false, unsaved: [],
};

function api(jobSearch: Partial<DesktopApi["jobSearch"]>, profile: object | null = null): DesktopApi {
  return {
    profile: { get: async () => profile },
    jobSearch: { state: async () => STATE, keep: async () => undefined, last: async () => null, sites: async () => [], onProgress: () => () => undefined, onChanged: () => () => undefined, ...jobSearch },
  } as unknown as DesktopApi;
}

test("when a job was updated and what its source did are said in words", () => {
  assert.equal(updatedLabel("2026-12-24T01:00:00", NOW), "今天更新");
  assert.equal(updatedLabel("2026-12-21T23:00:00", NOW), "3 天前更新");
  assert.equal(updatedLabel(null, NOW), "没写更新时间");
  assert.equal(placeLabel(job("1", { location: "", remote: true })), "没写地点 · 远程");
  assert.equal(placeLabel(job("1", { location: "Remote - Asia", remote: true })), "Remote - Asia");
  const source = { id: "didi", name: "滴滴招聘", home: "", moreUrl: null, kept: 3, read: 9, total: 9, message: null, readAt: null };
  assert.deepEqual((["done", "waiting", "failed", "skipped"] as const).map((state) => sourceStateLabel({ ...source, state })),
    ["3", "正在找…", "没读到", "没有搜"]);
});

test("the list is narrowed on this computer; a job without a date is not hidden by the date", () => {
  const jobs = [job("new"), job("old", { updatedAt: "2026-10-01T00:00:00Z" }), job("undated", { updatedAt: null }),
    job("away", { dismissed: true }), job("didi", { sourceId: "didi" })];
  const ids = (filter: Parameters<typeof shownJobs>[1]) => shownJobs(jobs, filter, "", NOW).map(({ id }) => id);
  assert.deepEqual(ids({ updated: "any", years: "any", pay: "any", source: "", dismissed: false }), ["new", "old", "undated", "didi"]);
  assert.deepEqual(ids({ updated: "7", years: "any", pay: "any", source: "", dismissed: false }), ["new", "undated", "didi"]);
  assert.deepEqual(ids({ updated: "any", years: "any", pay: "any", source: "didi", dismissed: true }), ["didi"]);
});

test("the first visit starts from the wanted job in the profile and asks no site", async () => {
  let asked = 0;
  const page = useJobSearch(api({ search: async () => { asked += 1; throw new Error("not asked"); } },
    { targetRoles: ["数据分析师"], targetLocations: ["杭州"], careerStage: "student" }));
  await page.prepare();
  assert.deepEqual({ ...page.form }, { keyword: "数据分析师", city: "杭州", kind: "campus" });
  assert.equal(asked, 0);
  page.form.keyword = " ";
  await page.search();
  assert.equal(page.error.value, "请先填写岗位或关键词");
  assert.equal(asked, 0);
});

test("a slow answer to an earlier search does not replace the later one", async () => {
  const waiting: Array<(value: JobSearchResult) => void> = [];
  const page = useJobSearch(api({ search: () => new Promise((resolve) => waiting.push(resolve)) }));
  page.form.keyword = "前端"; const first = page.search();
  page.form.keyword = "后端"; const second = page.search();
  waiting[1]!(result({ keyword: "后端", city: "", kind: "social" }, [job("b")])); await second;
  waiting[0]!(result({ keyword: "前端", city: "", kind: "social" }, [job("a")])); await first;
  assert.deepEqual(page.jobs.value.map(({ id }) => id), ["b"]);
  assert.equal(page.searching.value, false);
});

function actionsWith(jobSearch: Partial<DesktopApi["jobSearch"]>) {
  const events: unknown[] = [];
  const actions = useFoundJobActions({
    api: api(jobSearch), patch: (ids, change) => events.push(["patch", ids, change]),
    saved: (ids) => events.push(["saved", ids]), apply: (id) => events.push(["apply", id]),
    openInBrowser: async (url) => { events.push(["page", url]); },
  });
  return { actions, events };
}

test("jobs saved together can be applied to one after another; one job alone cannot", async () => {
  const { actions } = actionsWith({ save: async ([id]) => ({ saved: [{ id: id!, jdId: `jd-${id}` }], existing: [], failed: [] }) });
  await actions.save([job("a"), job("b"), job("d", { jdId: "jd-d" })]);
  assert.deepEqual([...actions.batch.value].sort(), ["jd-a", "jd-b", "jd-d"]);
  await actions.save([job("c")]);
  assert.deepEqual(actions.batch.value, []);
  await actions.save([job("e"), job("f")]);
  actions.clear();
  assert.deepEqual(actions.batch.value, []);
});

test("retrying the one job of a batch that failed keeps the whole batch to apply to", async () => {
  let fail = true;
  const { actions } = actionsWith({ save: async ([id]) => {
    if (id === "c" && fail) { fail = false; throw new Error("读取失败"); }
    return { saved: [{ id: id!, jdId: `jd-${id}` }], existing: [], failed: [] };
  } });
  await actions.save([job("a"), job("b"), job("c")]);
  await actions.retry();
  assert.deepEqual([...actions.batch.value].sort(), ["jd-a", "jd-b", "jd-c"]);
});

test("what a save came to is said in the language shown now, also when it was changed afterwards", async () => {
  const { actions } = actionsWith({ save: async ([id]) => ({ saved: [{ id: id!, jdId: `jd-${id}` }], existing: [], failed: [] }) });
  await actions.save([job("a")]);
  assert.equal(actions.notice.value?.text, "已存 1 个岗位");
  setLocale("en-US");
  try { assert.doesNotMatch(actions.notice.value!.text, /[\u4e00-\u9fff]/u); } finally { setLocale("zh-CN"); }
});

test("the offer to apply to a batch is still there for the page that is opened again, and the pages are told of the save", async () => {
  const run = createSaveRun();
  const waiting: Array<() => void> = [];
  const jobSearch = { save: ([id]: string[]) => new Promise<{ saved: Array<{ id: string; jdId: string }>; existing: []; failed: [] }>((resolve) =>
    waiting.push(() => resolve({ saved: [{ id: id!, jdId: `jd-${id}` }], existing: [], failed: [] }))) };
  const told: string[][] = [];
  const page = () => useFoundJobActions({ api: api(jobSearch), patch: () => undefined, saved: (ids) => told.push(ids), apply: () => undefined,
    openInBrowser: async () => undefined, run });
  const saving = page().save([job("a"), job("b")]);
  const again = page();
  for (let next = 0; next < 2; next += 1) { while (waiting.length <= next) await Promise.resolve(); waiting[next]!(); }
  await saving;
  assert.deepEqual([...again.batch.value].sort(), ["jd-a", "jd-b"]);
  assert.deepEqual(told, [["jd-a", "jd-b"]]);
});

test("several jobs are saved one after another; one that fails stays selected and can be tried again", async () => {
  const asked: string[] = [];
  const seen: unknown[] = [];
  let broken = true;
  const { actions, events } = actionsWith({ save: async ([id]) => {
    asked.push(id!);
    seen.push(actions.progress.value && { ...actions.progress.value });
    if (id === "c" && broken) return { saved: [], existing: [], failed: [{ id: "c", title: "产品经理", message: "暂时读不了，请稍后再试" }] };
    const kept = [{ id: id!, jdId: `jd-${id}` }];
    return { saved: id === "b" ? [] : kept, existing: id === "b" ? kept : [], failed: [] };
  } });
  for (const id of ["a", "b", "c"]) actions.pick(id, true);
  await actions.save([job("a"), job("b"), job("c"), job("d", { jdId: "jd-d" })]);
  assert.deepEqual(asked, ["a", "b", "c"], "a saved job is not saved again");
  assert.deepEqual(seen.at(-1), { done: 2, failed: 0, total: 3, stopping: false });
  assert.equal(actions.progress.value, undefined);
  assert.deepEqual([...actions.picked.value], ["c"]);
  assert.deepEqual(actions.notice.value, { text: "已存 1 个岗位 · 1 个之前存过 · 1 个没存成：暂时读不了，请稍后再试", failed: true });
  assert.deepEqual(actions.failures.value.map(({ job: failed, message }) => [failed.id, message]), [["c", "暂时读不了，请稍后再试"]]);
  assert.deepEqual(events.at(-1), ["saved", ["jd-a"]]);

  broken = false;
  await actions.retry();
  assert.deepEqual(asked, ["a", "b", "c", "c"]);
  assert.deepEqual([actions.failures.value, [...actions.picked.value]], [[], []]);
});

test("saving stops after the job in hand, and the others stay selected", async () => {
  const asked: string[] = [];
  const { actions } = actionsWith({ save: async ([id]) => {
    asked.push(id!);
    actions.stop();
    return { saved: [{ id: id!, jdId: `jd-${id}` }], existing: [], failed: [] };
  } });
  for (const id of ["a", "b", "c"]) actions.pick(id, true);
  await actions.save([job("a"), job("b"), job("c")]);
  assert.deepEqual([asked, [...actions.picked.value]], [["a"], ["b", "c"]]);
  assert.deepEqual(actions.notice.value, { text: "已存 1 个岗位 · 已停下，还有 2 个没有存", failed: false });
});

test("applying saves the job first, and opens the saved one when it exists", async () => {
  const { actions, events } = actionsWith({ save: async () => ({ saved: [{ id: "a", jdId: "jd-a" }], existing: [], failed: [] }) });
  await actions.apply(job("a"));
  await actions.apply(job("z", { jdId: "jd-z" }));
  assert.deepEqual(events.filter((event) => (event as unknown[])[0] === "apply"), [["apply", "jd-a"], ["apply", "jd-z"]]);
  const broken = actionsWith({ save: async () => ({ saved: [], existing: [], failed: [{ id: "a", title: "", message: "岗位无效" }] }) });
  await broken.actions.apply(job("a"));
  assert.deepEqual(broken.events, [], "nothing to apply for when saving failed");
});

test("the text of the job that is open is shown, not that of one clicked before", async () => {
  const waiting = new Map<string, (text: string) => void>();
  const { actions } = actionsWith({ detail: (id) => new Promise((resolve) => waiting.set(id, (text) => resolve({ job: job(id), text }))) });
  const first = actions.open(job("a")); const second = actions.open(job("b"));
  waiting.get("b")!("B 的内容"); await second;
  waiting.get("a")!("A 的内容"); await first;
  assert.equal(actions.text.value?.text, "B 的内容");
});

test("the first followed company is narrowed to what was searched for", async () => {
  const calls: unknown[] = [];
  const page = useFollowedCompanies(api({
    setCompanyFilter: async (filter) => { calls.push(filter); return { ...STATE, companyFilter: filter }; },
    follow: async (address) => { calls.push(address); return STATE; },
  }));
  await page.load();
  page.address.value = "https://jobs.lever.co/acme";
  await page.follow(page.address.value, { keyword: "产品经理 ", city: "上海" });
  assert.deepEqual(calls, [{ keyword: "产品经理", city: "上海" }, "https://jobs.lever.co/acme"]);
  assert.equal(page.address.value, "");
});

test("coming back to the page shows the last search again and asks no site", async () => {
  const query: JobSearchQuery = { keyword: "前端", city: "上海", kind: "social" };
  let progress: (next: JobSearchResult) => void = () => undefined;
  const page = useJobSearch(api({
    last: async () => result(query, [job("a")], false),
    search: async () => assert.fail("not asked"),
    onProgress: (listener) => { progress = listener; return () => undefined; },
  }));
  await page.prepare();
  assert.deepEqual([{ ...page.form }, page.jobs.value.length, page.searching.value], [query, 1, true], "it was still running");
  progress(result(query, [job("a"), job("b")]));
  assert.deepEqual([page.jobs.value.length, page.searching.value], [2, false]);
});

test("a job found on two sites is in the list of either, as the numbers of the sites say", () => {
  const jobs = [job("a"), job("b", { alsoOn: ["滴滴招聘"] }), job("c", { sourceId: "didi", sourceName: "滴滴招聘" })];
  const filter = { updated: "any", years: "any", pay: "any", source: "didi", dismissed: false } as const;
  assert.deepEqual(shownJobs(jobs, filter, "滴滴招聘", NOW).map(({ id }) => id), ["b", "c"]);
});

test("another search can start while one is running; the same one is not started twice", async () => {
  const asked: string[] = [];
  const page = useJobSearch(api({ search: ({ query }) => { asked.push(query.keyword); return new Promise(() => undefined); } }));
  page.form.keyword = "产品  经理"; void page.search(); void page.search();
  page.form.keyword = "前端"; void page.search();
  assert.deepEqual(asked, ["产品 经理", "前端"]);
});

test("what needs no reading works while a company is being read, and unfollowing can be taken back", async () => {
  const calls: string[] = [];
  const company = { id: "lever/acme", company: "Acme", pageUrl: "https://jobs.lever.co/acme", jobs: [], newCount: 0 };
  const page = useFollowedCompanies(api({
    state: async () => ({ ...STATE, companies: [company] }) as unknown as JobSearchState,
    check: () => new Promise(() => undefined),
    seen: async () => { calls.push("seen"); return page.state.value!; },
    setWatch: async (watch) => { calls.push(`watch ${watch}`); return { ...page.state.value!, watch }; },
    unfollow: async (id) => { calls.push(`unfollow ${id}`); return STATE; },
    follow: async (address) => { calls.push(`follow ${address}`); return STATE; },
  }));
  await page.load();
  void page.check();
  await page.seen("lever/acme"); await page.setWatch(false); await page.unfollow("lever/acme");
  assert.deepEqual(calls, ["seen", "watch false", "unfollow lever/acme"]);
  assert.equal(page.removed.value?.company, "Acme");
  page.busy.value = "";
  await page.restore();
  assert.equal(calls.at(-1), "follow https://jobs.lever.co/acme");
  assert.equal(page.removed.value, undefined);
});

test("opening a job corrects what the list did not know about its place", async () => {
  const { actions, events } = actionsWith({ detail: async (id) => ({ job: job(id, { location: "上海市浦东新区" }), text: "内容" }) });
  await actions.open(job("a", { unsureOfPlace: true }));
  assert.deepEqual(events, [["patch", ["a"], { location: "上海市浦东新区", unsureOfPlace: false }]]);
  assert.equal(actions.selected.value?.unsureOfPlace, false);
});

test("the name of a job site is translated wherever it is said, also in the tooltip", async () => {
  const source = await readFile(new URL("../src/desktop/renderer/src/find-jobs/JobSearchSites.vue", import.meta.url), "utf8");
  const said = source.match(/\{ site: [^}]+\}/gu) ?? [];
  assert.deepEqual(said, ["{ site: $t(site.name) }", "{ site: $t(site.name) }"]);
});

test("saving goes on when the page is left, and coming back finds the count, the stop button and the retry", async () => {
  const waiting: Array<() => void> = [];
  const asked: string[] = [];
  const jobSearch = {
    save: ([id]: string[]) => {
      asked.push(id!);
      return new Promise((done) => waiting.push(() => done({ saved: [], existing: [], failed: [{ id, message: "读取失败" }] })));
    },
  } as unknown as Partial<DesktopApi["jobSearch"]>;
  const run = createSaveRun();
  const page = () => useFoundJobActions({ api: api(jobSearch), patch: () => undefined, saved: () => undefined, apply: () => undefined,
    openInBrowser: async () => undefined, run });
  const first = page();
  const saving = first.save([job("1"), job("2"), job("3")]);
  const back = page();
  assert.deepEqual(back.progress.value, { done: 0, failed: 0, total: 3, stopping: false });
  await back.save([job("1")]);
  // The batch is written down first; the job is asked for right after.
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(asked, ["1"], "nothing is begun twice");
  back.stop();
  waiting[0]!();
  await saving;
  assert.deepEqual(back.failures.value.map((item) => item.job.id), ["1"]);
  assert.deepEqual([...back.picked.value].sort(), ["1", "2", "3"], "what was not saved stays picked");
  const again = back.retry();
  // The batch is written down first; the job is asked for right after.
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(asked, ["1", "1"]);
  waiting[1]!();
  await again;
});

test("sources that brought nothing add up to one line", () => {
  const source = (id: string, state: string, message: string | null = null) =>
    ({ id, name: id, home: "", moreUrl: null, kept: 0, read: 0, total: null, readAt: null, state, message }) as never;
  const some = sourceTrouble([source("a", "done"), source("b", "failed", "连接不上"), source("c", "failed", "连接不上"), source("d", "skipped", "别处")]);
  assert.deepEqual([some.failed, some.skipped, some.allFailed, some.shown.length, some.reasons.length], [2, 1, false, 1, 2]);
  assert.equal(sourceTrouble([source("a", "failed"), source("b", "skipped")]).allFailed, true);
  assert.equal(sourceTrouble([source("a", "done"), source("b", "done")]).reasons.length, 0);
});

test("a batch is written down before its first job is saved and forgotten when the run ends; one job is not", async () => {
  const calls: unknown[] = [];
  const { actions } = actionsWith({
    keep: async (input) => { calls.push([input.keep, input.jobIds]); },
    save: async ([id]) => { calls.push(id); return { saved: [{ id: id!, jdId: `jd-${id}` }], existing: [], failed: [] }; },
  });
  await actions.save([job("a"), job("b")]);
  assert.deepEqual(calls, [[true, ["a", "b"]], "a", "b", [false, ["a", "b"]]]);
  calls.length = 0;
  await actions.save([job("c")]);
  assert.deepEqual(calls, ["c"]);
});

test("a batch longer than the list on this computer holds is listed as far as it goes, and the rest joins as room is made", async () => {
  const listed = new Set<string>();
  let most = 0;
  let afterFirst: string[] = [];
  const { actions } = actionsWith({
    keep: async ({ jobIds, keep }) => {
      assert.ok(jobIds.length <= 500, "the app refuses a longer list");
      for (const id of jobIds) { if (keep) listed.add(id); else listed.delete(id); }
      most = Math.max(most, listed.size);
    },
    save: async ([id]) => {
      if (id === "2") afterFirst = [...listed];
      listed.delete(id!);
      return id === "0" ? { saved: [], existing: [], failed: [{ id, title: id, message: "没读到" }] }
        : { saved: [{ id: id!, jdId: `jd-${id}` }], existing: [], failed: [] };
    },
  });
  await actions.save(Array.from({ length: 520 }, (_, index) => job(String(index))));
  assert.deepEqual([afterFirst.length, afterFirst.includes("500"), afterFirst.includes("501"), afterFirst.includes("502")], [500, true, true, false]);
  assert.ok(most <= 501);
  assert.equal(listed.size, 0, "a run that came to its end leaves nothing behind");
});
