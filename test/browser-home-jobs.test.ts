import assert from "node:assert/strict";
import test from "node:test";

import type { JdRecord } from "../src/api/types.js";
import { BrowserHomeJobs, jobSitesFor, jobsToApplyTo } from "../src/desktop/main/browser/browser-home-jobs.js";
import { browserHomeTaskKey, browserHomeUrl } from "../src/desktop/main/browser/browser-home-page.js";

const job = (id: string, more: Partial<JdRecord> = {}) => ({
  id, title: `Job ${id}`, company: "Acme", sourceUrl: `https://jobs.example/${id}`, createdAt: `2026-01-0${id}T00:00:00Z`, ...more,
}) as JdRecord;
const html = (url: string) => decodeURIComponent(url.slice(url.indexOf(",") + 1));

test("shows the newest saved jobs that have a page and no application", () => {
  const saved = [job("1"), job("2"), job("3", { status: "archived" }), job("4", { sourceUrl: null }),
    job("5", { sourceUrl: "javascript:alert(1)" }), job("6")];
  assert.deepEqual(jobsToApplyTo(saved, [{ jdId: "1" }, { jdId: null }]).map(({ title }) => title), ["Job 6", "Job 2"]);
  assert.equal(jobsToApplyTo(Array.from({ length: 9 }, (_item, index) => job(String(index))), []).length, 5);
});

test("the sites of the user's language come first and nothing promises to apply by itself", () => {
  assert.equal(jobSitesFor("zh-CN")[0]?.name, "BOSS直聘");
  assert.equal(jobSitesFor("en-US")[0]?.name, "LinkedIn");
  for (const locale of ["zh-CN", "en-US"] as const) {
    assert.ok(jobSitesFor(locale).every(({ url }) => url.startsWith("https://")));
    assert.doesNotMatch(html(browserHomeUrl("light", locale, "t")), /自动投递|auto.?apply/iu);
  }
});

test("job names from web pages are text on the home page", () => {
  const page = html(browserHomeUrl("light", "zh-CN", "t", null, [{ title: "<b>x</b>", company: "A&B", url: "https://a.example/?a=1&b=\"2" }]));
  assert.match(page, /还没投的岗位/u);
  assert.match(page, /&lt;b&gt;x&lt;\/b&gt;/u);
  assert.match(page, /href="https:\/\/a\.example\/\?a=1&amp;b=&quot;2"/u);
  assert.doesNotMatch(html(browserHomeUrl("light", "zh-CN", "t")), /还没投的岗位/u);
});

test("an address typed on the home page is opened, words are searched for", () => {
  const script = /<script>([\s\S]*)<\/script>/u.exec(html(browserHomeUrl("light", "zh-CN", "t")))![1]!;
  const go = (value: string) => {
    let submit: ((event: unknown) => void) | undefined;
    const window = { location: { href: "" } };
    const document = { getElementById: (id: string) => id === "q" ? { value } : { addEventListener: (_name: string, run: typeof submit) => { submit = run; } } };
    new Function("document", "window", script)(document, window);
    submit!({ preventDefault() {} });
    return window.location.href;
  };
  assert.equal(go(" https://a.example/x "), "https://a.example/x");
  assert.equal(go("jobs.example/42"), "https://jobs.example/42");
  assert.equal(go("Node.js"), "https://www.bing.com/search?q=Node.js");
  assert.equal(go("nextjs.example/x.js"), "https://nextjs.example/x.js");
  assert.equal(go("前端 实习"), `https://www.bing.com/search?q=${encodeURIComponent("前端 实习")}`);
});

test("an open home page follows the list only when it changed", async () => {
  let changes = 0;
  const jobs = new BrowserHomeJobs(() => { changes += 1; });
  let list = [{ title: "A", company: "", url: "https://a.example" }];
  jobs.connect(async () => list);
  await jobs.refresh();
  await jobs.refresh();
  assert.equal(changes, 1);
  const before = browserHomeTaskKey(null, jobs.list());
  list = [];
  await jobs.refresh();
  assert.notEqual(browserHomeTaskKey(null, jobs.list()), before);
  jobs.connect(async () => { throw new Error("signed out"); });
  await jobs.refresh();
  assert.deepEqual(jobs.list(), []);
});
