import assert from "node:assert/strict";
import test from "node:test";

import { CompanyBoards } from "../src/job-search/board-reader.js";
import { JobSourceError, PoliteJobFetcher } from "../src/job-search/job-reader.js";
import { scheduleChecks } from "../src/desktop/main/job-search/check-schedule.js";
import { dismissInput, idsInput, keepInput, searchInput } from "../src/desktop/main/job-search/job-search-input.js";
import { desktopErrorMessage } from "../src/desktop/renderer/src/chat/desktop-error-message.js";
import type { JobSearchResult } from "../src/desktop/shared/types.js";
import { setup } from "./support/job-search-setup.js";
import { fixture } from "./support/job-source-fixtures.js";

const QUERY = { keyword: "产品经理", city: "", kind: "social" } as const;
const ALL_SOCIAL = [
  ["/Query?", fixture("tencent-list.json")], ["/ByPostId?", fixture("tencent-detail.json")],
  ["/front/list", fixture("didi-list.json")], ["/social-list", 503], ["/api/v1/jobs", fixture("workable-search.json")],
] as const;

test("a search shows each source as it answers, and one that fails is only noted", async () => {
  const { service, sites, stored } = setup(ALL_SOCIAL);
  const steps: JobSearchResult[] = [];
  const result = await service.search(QUERY, false, (step) => steps.push(step));
  assert.ok(steps.length >= 4 && !steps[0]!.done && steps[0]!.jobs.length === 0);
  assert.ok(result.done && result.jobs.length > 0);
  const states = Object.fromEntries(result.sources.map((source) => [source.id, source.state]));
  assert.deepEqual(states, { tencent: "done", didi: "done", baidu: "failed", workable: "done", "hk-government": "skipped" });
  assert.match(result.sources.find(({ id }) => id === "baidu")!.message!, /稍后再试/u);
  const tencent = result.sources.find(({ id }) => id === "tencent")!;
  assert.ok(tencent.read === 3 && tencent.total! > 3, "says that it read only the first ones");
  assert.equal("text" in result.jobs[0]!, false, "the list stays small");
  assert.deepEqual(stored.value?.lastQuery, QUERY);
  const asked = sites.asked.length;
  await service.search(QUERY, false, () => undefined);
  assert.equal(sites.asked.length, asked + 1, "only the source that failed is asked again");
});

test("saving reads the whole posting, splits its requirements and knows it afterwards", async () => {
  const { service, jobs, sites } = setup(ALL_SOCIAL);
  assert.equal(await service.last(), null);
  const { jobs: found } = await service.search(QUERY, false, () => undefined);
  const [first] = found.filter(({ sourceId }) => sourceId === "tencent");
  assert.deepEqual(await service.save([first!.id]), { saved: [{ id: first!.id, jdId: "jd-1" }], existing: [], failed: [] });
  const [jd] = jobs.items;
  assert.equal(jd!.company, "腾讯");
  assert.equal(jd!.sourceUrl, first!.url);
  assert.match(jd!.rawText, /任职要求/u);
  assert.ok(jd!.required.length > 2);
  assert.deepEqual((await service.save([first!.id])).existing, [{ id: first!.id, jdId: "jd-1" }]);
  const asked = sites.asked.length;
  const last = await service.last();
  assert.deepEqual([last!.query, last!.done, last!.jobs.length, last!.jobs.find(({ id }) => id === first!.id)?.jdId], [QUERY, true, found.length, "jd-1"]);
  assert.equal(sites.asked.length, asked, "coming back to the page asks no site");
  const again = await service.search(QUERY, false, () => undefined);
  assert.equal(again.jobs.find(({ id }) => id === first!.id)?.jdId, "jd-1", "marked as saved");
});

test("a found job completes the one that was only recorded with an application", async () => {
  const { service, jobs } = setup(ALL_SOCIAL);
  const { jobs: found } = await service.search(QUERY, false, () => undefined);
  const [byName, byAddress] = found.filter(({ sourceId }) => sourceId === "tencent");
  const recorded = (id: string, title: string, company: string, sourceUrl: string | null) => jobs.items.push({
    id, title, company, location: null, sourceUrl, rawText: "", required: [], preferred: [],
  });
  recorded("jd-name", byName!.title, "腾讯", null);
  recorded("jd-address", "我投的那个岗位", "腾讯科技", byAddress!.url);
  const shown = await service.last();
  assert.equal(shown!.jobs.find(({ id }) => id === byAddress!.id)!.jdId, null, "an empty one does not count as saved");
  assert.deepEqual((await service.save([byName!.id, byAddress!.id])).saved,
    [{ id: byName!.id, jdId: "jd-name" }, { id: byAddress!.id, jdId: "jd-address" }]);
  assert.equal(jobs.items.length, 2, "the application keeps its job");
  assert.deepEqual(jobs.items.map(({ title, company }) => [title, company]), [[byName!.title, "腾讯"], ["我投的那个岗位", "腾讯科技"]]);
  for (const { rawText, required, sourceUrl } of jobs.items) assert.ok(/任职要求/u.test(rawText) && required.length && sourceUrl);
  assert.deepEqual((await service.save([byName!.id])).existing, [{ id: byName!.id, jdId: "jd-name" }]);
});

test("one title in two cities is two jobs, and a job that cannot be read does not stop the others", async () => {
  const list = JSON.parse(fixture("didi-list.json")) as { data: { items: Array<Record<string, unknown>> } };
  const [one] = list.data.items;
  list.data.items = [one!, { ...one, jdId: 2, workArea: "上海市", jobDuty: "1、负责上海业务的产品规划\n2、与本地团队合作", jobQualification: "1、三年以上经验" }];
  const { service, jobs } = setup([["/front/list", JSON.stringify(list)], ["/Query?", fixture("tencent-list.json")]]);
  const found = await service.search({ ...QUERY, keyword: "" }, false, () => undefined);
  const didi = found.jobs.filter(({ sourceId }) => sourceId === "didi").map(({ id }) => id);
  const tencent = found.jobs.find(({ sourceId }) => sourceId === "tencent")!.id;
  const saved = await service.save([didi[0]!, tencent, didi[1]!]);
  assert.equal(saved.saved.length, 2);
  assert.deepEqual(saved.failed.map(({ id }) => id), [tencent]);
  assert.deepEqual(jobs.items.map(({ location }) => location).sort(), ["上海市", "北京市"].sort());
});

test("a company is followed by its careers address, and its next jobs are new", async () => {
  const board = JSON.parse(fixture("ashby.json")) as { jobs: Array<Record<string, unknown>> };
  const replies: Array<[string, string]> = [["job-board/notion", JSON.stringify(board)]];
  const { service, changes, clock, make, stored } = setup(replies);
  const state = await service.follow("https://jobs.ashbyhq.com/notion/123");
  assert.deepEqual(state.companies.map(({ id, company, newCount, open }) => [id, company, newCount, open]), [["ashby/notion", "Notion", 0, 2]]);
  await assert.rejects(service.follow("https://jobs.ashbyhq.com/notion"), /已经在关注列表里/u);
  board.jobs.push({ ...board.jobs[0]!, id: "another", title: "Another role", jobUrl: "https://jobs.ashbyhq.com/notion/another" });
  replies[0]![1] = JSON.stringify(board);
  await service.checkDue();
  assert.equal((await service.state()).companies[0]!.newCount, 0, "read a moment ago");
  clock.now = new Date("2026-12-24T15:00:00Z");
  const restarted = make();
  await restarted.checkDue();
  assert.equal(changes.at(-1)!.companies[0]!.newCount, 1);
  const isNew = changes.at(-1)!.companies[0]!.jobs.find((job) => job.isNew)!;
  assert.equal(isNew.title, "Another role");
  assert.match((await restarted.detail(isNew.id)).text, /\w/u);
  assert.equal((await restarted.seen("ashby/notion")).companies[0]!.newCount, 0);
  await restarted.setWatch(false);
  clock.now = new Date("2026-12-25T15:00:00Z");
  const before = stored.value!.companies[0]!.checkedAt;
  await restarted.checkDue();
  assert.equal(stored.value!.companies[0]!.checkedAt, before, "switched off");
  assert.equal((await restarted.unfollow("ashby/notion")).companies.length, 0);
});

test("a company's own page leads to its system; one without a known system says what to do", async () => {
  const page = '<iframe src="https://boards.greenhouse.io/embed/job_board?for=acme"></iframe>';
  const { service } = setup([["boards/acme/jobs", '{"jobs":[]}']], page);
  assert.equal((await service.follow("www.acme.com/careers")).companies[0]!.id, "greenhouse/acme");
  await assert.rejects(setup([]).service.follow("https://www.acme.com/careers"), /内置浏览器/u);
  await assert.rejects(setup([]).service.follow("https://jobs.lever.co/nobody"), /没有找到公开的招聘页/u);
  // Pasting the text helps with the page of one job, not with the careers page of a company.
  const gone = new CompanyBoards(new PoliteJobFetcher(fetch), async () => { throw new Error("这个页面不存在（状态码 404），岗位可能已下线。请核对链接，或直接粘贴正文"); });
  await assert.rejects(gone.locate("https://www.acme.com/careers"), { message: "没有找到公开的招聘页，请核对网址" });
});

test("a failed check keeps the jobs known so far", async () => {
  const replies: Array<[string, string | number]> = [["job-board/notion", fixture("ashby.json")]];
  const { service, clock } = setup(replies);
  await service.follow("https://jobs.ashbyhq.com/notion");
  replies[0]![1] = 500;
  clock.now = new Date("2026-12-25T08:00:00Z");
  const [company] = (await service.check()).companies;
  assert.match(company!.problem!, /稍后再试/u);
  assert.equal(company!.jobs.length, 2);
});

test("nothing is written once the user's data is gone", async () => {
  const { service, open, stored } = setup([]);
  open.value = false;
  await service.dismiss(["x"], true);
  assert.equal(stored.value, undefined);
});

test("what the page sends is checked", () => {
  assert.deepEqual(searchInput({ query: { keyword: "  产品  经理 ", city: "", kind: "campus" } }), { query: { keyword: "产品 经理", city: "", kind: "campus" }, refresh: false });
  for (const value of [null, {}, { query: { keyword: 1, city: "", kind: "social" } }, { query: { keyword: "", city: "", kind: "x" } },
    { query: { keyword: "a".repeat(101), city: "", kind: "social" } }, { query: { keyword: "", city: "", kind: "social", url: "x" } }]) {
    assert.throws(() => searchInput(value), /搜索条件/u);
  }
  assert.throws(() => idsInput([]), /先选择/u);
  assert.throws(() => idsInput(Array.from({ length: 51 }, String)), /最多处理 50/u);
  assert.deepEqual(dismissInput({ jobIds: ["a", "a"], dismissed: true }), { jobIds: ["a"], dismissed: true });
});

test("the page shows what went wrong without the name of the error", () => {
  for (const error of [new JobSourceError("请稍后再试"), new TypeError("请稍后再试"), new Error("请稍后再试")]) {
    // How Electron hands an error of the main process to the page.
    assert.equal(desktopErrorMessage(new Error(`Error invoking remote method 'job-search:follow': ${String(error)}`)), "请稍后再试");
  }
});

test("the regular check runs until the window closes and never keeps the program running", (context) => {
  const timers = () => process.getActiveResourcesInfo().filter((name) => name === "Timeout").length;
  const before = timers();
  scheduleChecks({ once: (_event, close) => { close(); } }, () => undefined);
  scheduleChecks({ once: () => undefined }, () => undefined);
  assert.equal(timers(), before);

  context.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  let [checks, close] = [0, () => {}];
  scheduleChecks({ once: (_event, listener) => { close = listener; } }, () => { checks += 1; });
  context.mock.timers.tick(60_000);
  assert.equal(checks, 1, "soon after the start");
  context.mock.timers.tick(60 * 60_000);
  assert.equal(checks, 3);
  close();
  context.mock.timers.tick(60 * 60_000);
  assert.equal(checks, 3);
});

test("a batch that was cut off by a quit is known again after the next start, and goes on without a search", async () => {
  const { service, jobs, sites, make, changes } = setup(ALL_SOCIAL);
  const { jobs: found } = await service.search(QUERY, false, () => undefined);
  const ids = found.filter(({ sourceId }) => sourceId === "tencent").slice(0, 3).map(({ id }) => id);
  await service.keep(ids, true);
  await service.save([ids[0]!]);
  const asked = sites.asked.length;

  const next = make();
  const state = await next.state();
  assert.deepEqual(state.unsaved.map(({ id }) => id), ids.slice(1));
  assert.equal(sites.asked.length, asked, "opening the app asks no site");
  for (const job of state.unsaved) await next.save([job.id]);
  assert.equal(jobs.items.length, 3);
  assert.deepEqual((await next.state()).unsaved, []);
  assert.deepEqual(changes.at(-1)!.unsaved, []);
});

test("a batch the user stopped or gave up is not offered again, and the list is checked", async () => {
  const { service, make } = setup(ALL_SOCIAL);
  const { jobs: found } = await service.search(QUERY, false, () => undefined);
  const ids = found.slice(0, 2).map(({ id }) => id);
  await service.keep(ids, true);
  await service.keep(ids, false);
  assert.deepEqual((await make().state()).unsaved, []);
  assert.throws(() => keepInput({ jobIds: [], keep: true }), /岗位无效/u);
  assert.throws(() => keepInput({ jobIds: ["a"] }), /岗位无效/u);
  assert.throws(() => keepInput({ jobIds: Array.from({ length: 501 }, (_, index) => `x/${index}`), keep: true }), /岗位无效/u);
});

test("the list of a batch names a job once, holds the latest 500, and is not written again after a clear", async () => {
  const { service, stored, open } = setup(ALL_SOCIAL);
  const { jobs: found } = await service.search(QUERY, false, () => undefined);
  const [first, second, third] = found.map(({ id }) => id);
  await service.keep([first!, second!], true);
  await service.keep([second!, third!], true);
  assert.deepEqual(stored.value!.unsaved!.map(({ id }) => id), [first, second, third]);

  const [job] = stored.value!.unsaved!;
  const next = setup(ALL_SOCIAL);
  next.stored.value = { ...stored.value!, unsaved: Array.from({ length: 500 }, (_, index) => ({ ...job!, id: `old/${index}`, url: `https://jobs.example/${index}` })) };
  await next.service.search(QUERY, false, () => undefined);
  await next.service.keep([first!], true);
  const ids = next.stored.value!.unsaved!.map(({ id }) => id);
  assert.deepEqual([ids.length, ids[0], ids.at(-1)], [500, "old/1", first]);

  // The clear takes the file away; a batch that is still running must not bring it back.
  open.value = false;
  delete stored.value;
  await service.keep([first!], true);
  await service.keep([first!], false);
  assert.equal(stored.value, undefined);
});

test("a job of the cut off batch that was saved from the built-in browser is off the list on this computer", async () => {
  const { service, jobs, stored, changes } = setup(ALL_SOCIAL);
  const { jobs: found } = await service.search(QUERY, false, () => undefined);
  const [first, second] = found.filter(({ sourceId }) => sourceId === "tencent");
  await service.keep([first!.id, second!.id], true);
  jobs.items.push({ id: "jd-web", title: first!.title, company: "腾讯", location: null, sourceUrl: first!.url, rawText: "岗位描述", required: [], preferred: [] });
  await service.librarySaved();
  assert.deepEqual(stored.value!.unsaved!.map(({ id }) => id), [second!.id]);
  assert.deepEqual(changes.at(-1)!.unsaved.map(({ id }) => id), [second!.id]);
  // Deleting the saved job later does not bring the reminder back.
  jobs.items.length = 0;
  assert.deepEqual((await service.state()).unsaved.map(({ id }) => id), [second!.id]);
});

test("a job kept from a company that was unfollowed since is not saved with half its description", async () => {
  const { service, jobs, make } = setup([["/postings?", fixture("smartrecruiters-list.json")]]);
  const [company] = (await service.follow("https://careers.smartrecruiters.com/BoschGroup")).companies;
  const ids = company!.jobs.slice(0, 2).map(({ id }) => id);
  await service.keep(ids, true);
  await service.unfollow(company!.id);
  const saved = await make().save([ids[0]!]);
  assert.deepEqual([saved.saved, saved.failed.map(({ message }) => message), jobs.items], [[], ["这个岗位的内容已经不在了，请重新搜索"], []]);
});
