import assert from "node:assert/strict";
import test from "node:test";

import type { JdFormInput } from "../src/jd/library-types.js";
import type { PageLink } from "../src/jd/page/open-page.js";
import { JOB_PAGE_PROBLEMS, NoJobOnPageError } from "../src/jd/page/page-problem.js";
import { BrowserJobCapture, type JobLibrary } from "../src/desktop/main/browser/browser-job-capture.js";
import { registerBrowserJobsIpc } from "../src/desktop/main/browser/browser-jobs-ipc.js";

const SITE = "https://www.jobs.example";
const DETAIL = "数据分析师\n青橙数科\n杭州 · 20-30K\n岗位职责\n- 搭建指标体系\n- 产出周报\n任职要求\n- 熟悉 SQL\n- 3 年以上经验";
const snapshot = (over: Record<string, unknown> = {}) => ({
  url: `${SITE}/job/1001.html`, title: "数据分析师_青橙数科招聘", metaDescription: "", ogTitle: "", ogDescription: "", text: DETAIL,
  textTruncated: false, formFields: [], headings: ["数据分析师"], jobData: [], ...over,
});
const card = (id: number, title: string, company: string): PageLink =>
  ({ href: `${SITE}/job/${id}.html?utm_source=list`, text: title, company, card: `${title}\n20-30K\n杭州\n3-5年\n本科\n${company}` });
const LIST = [card(1001, "数据分析师", "青橙数科"), card(1002, "产品经理", "云杉科技"), card(1003, "测试工程师", "白鹭软件"), card(1004, "运营专员", "松果文化")];

function setup(page: { snapshot: any; links: PageLink[] }, readLink: (url: string) => Promise<any> = async () => { throw new Error("not asked"); }) {
  const saved: any[] = [];
  const sources: Array<string | undefined> = [];
  const waiting = new Map<string, { id?: string; form: JdFormInput }>();
  const library: JobLibrary = {
    listJds: async () => ({ items: saved, nextCursor: null }) as any,
    proposals: {
      revise: async () => assert.fail("nothing is filled in"),
      prepareCreate: async (form: JdFormInput, from?: string) => { sources.push(from); waiting.set(`p${waiting.size}`, { form }); return { id: `p${waiting.size - 1}`, duplicate: null } as any; },
      prepareUpdate: async (id: string, form: JdFormInput) => { waiting.set(`p${waiting.size}`, { id, form }); return { id: `p${waiting.size - 1}` } as any; },
      execute: async (proposalId: string) => {
        const { id, form } = waiting.get(proposalId)!;
        const record = { ...form, id: id ?? `jd${saved.length}`, requirements: [...form.required, ...form.preferred] };
        if (id) saved[saved.findIndex((jd) => jd.id === id)] = record; else saved.push(record);
        return { jdId: record.id, title: record.title } as any;
      },
    },
  };
  const ports = { readPage: async () => page, readLink, library: async () => library };
  return { saved, sources, page, library, capture: new BrowserJobCapture(ports) };
}

test("the job of the open page is saved under the names the user corrected, without a model", async () => {
  const { capture, saved, sources } = setup({ snapshot: snapshot(), links: [] });
  const view = await capture.read();
  assert.deepEqual([view.job?.title, view.job?.company, view.job?.requirementLines, view.jobs], ["数据分析师", "青橙数科", 4, []]);
  assert.deepEqual(await capture.saveJob({ readId: view.readId, title: "数据分析师（指标）", company: "青橙数科", location: "杭州" }),
    { jdId: "jd0", title: "数据分析师（指标）", state: "saved" });
  assert.deepEqual(sources, ["browser"], "the job library says the job came from a page, not that it was typed");
  assert.deepEqual([saved[0].sourceUrl, saved[0].location, saved[0].required.length], [`${SITE}/job/1001.html`, "杭州", 4]);
  assert.match(saved[0].rawText, /熟悉 SQL/u);
  const again = await capture.read();
  assert.deepEqual(again.job?.saved, { jdId: "jd0", completes: false });
  assert.equal((await capture.saveJob({ readId: again.readId, title: "数据分析师", company: "", location: "" })).state, "known");
  assert.equal(saved.length, 1);
});

test("what was read from one page is never saved for another", async () => {
  const { capture, page } = setup({ snapshot: snapshot(), links: [] });
  const old = await capture.read();
  page.snapshot = snapshot({ url: "about:blank" });
  const now = await capture.read();
  assert.deepEqual([now.job, now.jobs], [undefined, []]);
  await assert.rejects(capture.saveJob({ readId: old.readId, title: "x", company: "", location: "" }), /页面已经换了/u);
  await assert.rejects(capture.saveJobs({ readId: old.readId, urls: [] }), /页面已经换了/u);
});

test("a list is ticked and saved; behind a sign-in the card is kept, and the job page completes it later", async () => {
  const asked: string[] = [];
  const { capture, page, saved } = setup({ snapshot: snapshot({ url: `${SITE}/search?q=x`, title: "搜索结果", headings: [], text: "搜索结果" }), links: LIST }, async (url) => {
    asked.push(url);
    throw new NoJobOnPageError("login", { url, title: "", text: "" });
  });
  const view = await capture.read();
  assert.equal(view.job, undefined);
  assert.deepEqual(view.jobs.map(({ title, company, saved: known }) => [title, company, known]),
    [["数据分析师", "青橙数科", false], ["产品经理", "云杉科技", false], ["测试工程师", "白鹭软件", false], ["运营专员", "松果文化", false]]);
  assert.match(view.jobs[1]!.facts, /20-30K/u);
  const { items } = await capture.saveJobs({ readId: view.readId, urls: [`${SITE}/job/1001.html`, `${SITE}/job/1002.html`, `${SITE}/job/1003.html`, "https://elsewhere.example/1"] });
  assert.deepEqual(items.map(({ state }) => state), ["card", "card", "card"], "an address that was not on the page is not saved");
  assert.ok(asked.length <= 2, "a site that wants a sign-in is not asked for every job");
  assert.deepEqual([saved[0].title, saved[0].company, saved[0].required], ["数据分析师", "青橙数科", []]);
  Object.assign(page, { snapshot: snapshot(), links: [] });
  const opened = await capture.read();
  assert.equal(opened.job?.saved?.completes, true);
  assert.equal((await capture.saveJob({ readId: opened.readId, title: "数据分析师", company: "青橙数科", location: "" })).state, "updated");
  assert.equal(saved.find(({ title }) => title === "数据分析师").required.length, 4);
  assert.equal(saved.length, 3);
});

test("one click saved in several calls asks a site that wants a sign-in once, even after the page was read again", async () => {
  const asked: string[] = [];
  const { capture, saved } = setup({ snapshot: snapshot({ url: `${SITE}/search?q=x`, title: "搜索结果", headings: [], text: "搜索结果" }), links: LIST }, async (url) => {
    asked.push(url);
    throw new NoJobOnPageError("login", { url, title: "", text: "" });
  });
  const view = await capture.read();
  const one = (path: string, fresh: boolean) => capture.saveJobs({ readId: view.readId, urls: [`${SITE}${path}`], fresh });
  await one("/job/1001.html", true);
  await capture.read();
  assert.deepEqual((await one("/job/1002.html", false)).items.map(({ state }) => state), ["card"]);
  assert.deepEqual([asked.length, saved.length], [1, 2]);
  await assert.rejects(one("/job/1003.html", true), /页面已经换了/u, "a new click needs the list that is open");
  // A retry the user asked for asks the site again.
  await capture.saveJobs({ readId: view.readId, urls: [`${SITE}/job/1003.html`], fresh: false, again: true });
  assert.equal(asked.length, 2);
});

test("a job that is gone is not kept from its card, and the reason is told", async () => {
  const { capture } = setup({ snapshot: snapshot({ url: `${SITE}/search`, title: "搜索", headings: [], text: "搜索" }), links: LIST },
    async (url) => { throw new NoJobOnPageError("closed", { url, title: "", text: "" }); });
  const view = await capture.read();
  const result = await capture.saveJobs({ readId: view.readId, urls: [`${SITE}/job/1002.html`] });
  assert.deepEqual(result, { items: [{ url: `${SITE}/job/1002.html`, state: "failed" }], reason: JOB_PAGE_PROBLEMS.closed });
});

test("beside a list, the text of the chosen job is saved with the link of that job", async () => {
  const { capture, saved } = setup({ snapshot: snapshot({ url: `${SITE}/web/geek/jobs?query=x`, title: "职位搜索" }), links: LIST });
  const view = await capture.read();
  assert.equal(view.job?.title, "数据分析师");
  assert.equal(view.jobs.length, 4);
  await capture.saveJob({ readId: view.readId, title: "数据分析师", company: "青橙数科", location: "" });
  assert.equal(saved[0].sourceUrl, `${SITE}/job/1001.html`);
});

test("only the toolbar of the browser window may ask, and only for what a person could have typed", async () => {
  const handlers = new Map<string, (event: unknown, input?: unknown) => any>();
  const requests: unknown[] = [];
  const shell = {};
  let shown = 0;
  let told = 0;
  const { page, library, saved } = setup({ snapshot: snapshot(), links: [] });
  registerBrowserJobsIpc({
    handle: (channel: string, run: any) => handlers.set(channel, run), on: (channel: string, run: any) => handlers.set(channel, run),
    removeHandler: () => undefined, removeAllListeners: () => undefined,
  } as any, { shellWebContents: () => shell, readOpenPage: async () => page, requestInApp: (request: unknown) => requests.push(request),
    forms: { showNextButton: () => { shown += 1; } } } as any, async () => library, () => { told += 1; });
  const call = (channel: string, input?: unknown, sender: object = shell) => handlers.get(channel)!({ sender }, input);
  assert.throws(() => call("browser-jobs:read", undefined, {}), /Unauthorized/u);
  const { readId } = await call("browser-jobs:read");
  for (const bad of [null, { readId }, { readId, title: "x".repeat(301), company: "", location: "" }]) assert.throws(() => call("browser-jobs:save", bad));
  assert.throws(() => call("browser-jobs:save-list", { readId, urls: [] }), /请选择/u);
  assert.equal(saved.length, 0);
  call("browser-jobs:open-in-app", "jd0", {});
  call("browser-jobs:open-in-app", "x".repeat(201));
  call("browser-jobs:open-in-app", "jd0");
  assert.deepEqual(requests, [{ kind: "open-job", jdId: "jd0" }]);
  call("browser-jobs:show-next", undefined, {});
  assert.equal(shown, 0);
  call("browser-jobs:show-next");
  assert.equal(shown, 1);
  assert.equal(told, 0);
  await call("browser-jobs:save", { readId, title: "数据分析师", company: "青橙数科", location: "" });
  assert.equal(told, 1, "the job search hears that a job was saved");
});

test("a card on one line does not repeat the name and the place", async () => {
  const links = LIST.map((link) => ({ ...link, card: `${link.text} 上海 20K-35K`, company: "" }));
  const { capture } = setup({ snapshot: snapshot({ url: `${SITE}/search?q=x`, title: "搜索结果", headings: [], text: "搜索结果" }), links });
  const [first] = (await capture.read()).jobs;
  assert.deepEqual([first!.title, first!.location, first!.facts], ["数据分析师", "上海", "20K-35K"]);
});

test("completing a saved job keeps the names the user gave it, and what the page does not say", async () => {
  const { capture, saved, page } = setup({ snapshot: snapshot(), links: [] });
  saved.push({ id: "mine", title: "数据分析师（指标组）", company: "青橙", location: "杭州 · 滨江", sourceUrl: `${SITE}/job/1001.html`, rawText: "卡片", requirements: [], required: [], preferred: [] });
  const { readId, job } = await capture.read();
  assert.deepEqual([job?.title, job?.company, job?.location, job?.saved], ["数据分析师（指标组）", "青橙", "杭州 · 滨江", { jdId: "mine", completes: true }]);
  await capture.saveJob({ readId, title: job!.title, company: job!.company, location: job!.location });
  assert.deepEqual([saved.length, saved[0].title, saved[0].location, saved[0].required.length], [1, "数据分析师（指标组）", "杭州 · 滨江", 4]);
  // Prose without any heading completes the card of a list too.
  saved[0] = { ...saved[0], rawText: "卡片", requirements: [], required: [] };
  page.snapshot = snapshot({ text: `数据分析师\n${"你会和产品、运营一起把数据变成决定，也会写报告给管理层看。".repeat(12)}` });
  assert.deepEqual((await capture.read()).job?.saved, { jdId: "mine", completes: true });
});

test("the job of a list is known again whatever the site adds to its address on the next visit", async () => {
  const address = (visit: string) => `${SITE}/job_detail/3f1a9c0b2d7e1XB_29-1EFo~.html?lid=${visit}&securityId=${visit}`;
  const links = LIST.map((link, index) => ({ ...link, href: address("second").replace("3f1a", index ? `${index}b7a` : "3f1a") }));
  const { capture, saved } = setup({ snapshot: snapshot({ url: `${SITE}/search?q=x`, title: "搜索", headings: [], text: "搜索" }), links });
  saved.push({ id: "a", title: "数据分析师", company: "青橙数科", sourceUrl: address("first"), rawText: "x", requirements: [] });
  assert.deepEqual((await capture.read()).jobs.map(({ saved: known }) => known), [true, false, false, false]);
});

test("one text for two cities is two jobs, and one text on two sites is one", async () => {
  const { capture, saved, page } = setup({ snapshot: snapshot(), links: [] });
  const first = await capture.read();
  await capture.saveJob({ readId: first.readId, title: "数据分析师", company: "青橙数科", location: "杭州" });
  page.snapshot = snapshot({ url: `${SITE}/job/2002.html`, text: DETAIL.replace("杭州", "上海") });
  const other = await capture.read();
  assert.equal(other.job?.saved, undefined);
  assert.equal((await capture.saveJob({ readId: other.readId, title: "数据分析师", company: "青橙数科", location: "上海" })).state, "saved");
  page.snapshot = snapshot({ url: "https://careers.example/p/77" });
  assert.equal((await capture.read()).job?.saved?.completes, false);
  assert.equal(saved.length, 2);
});

test("a page that stayed empty in the background does not keep the other pages of its site from being read", async () => {
  const asked: string[] = [];
  const { capture } = setup({ snapshot: snapshot({ url: `${SITE}/search?q=x`, title: "搜索结果", headings: [], text: "搜索结果" }), links: LIST }, async (url) => {
    asked.push(url);
    throw new NoJobOnPageError("script", { url, title: "", text: "" });
  });
  const view = await capture.read();
  const urls = [1001, 1002, 1003, 1004].map((id) => `${SITE}/job/${id}.html`);
  const { items } = await capture.saveJobs({ readId: view.readId, urls });
  assert.deepEqual(items.map(({ state }) => state), ["card", "card", "card", "card"]);
  assert.equal(asked.length, 4);
});
