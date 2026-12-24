import assert from "node:assert/strict";
import test from "node:test";

import { JOB_SEARCH_SOURCES, jobSearchSource } from "../src/job-search/sources/index.js";
import type { JobSearchQuery } from "../src/job-search/types.js";
import { splitRequirementLines } from "../src/jd/requirement-lines.js";
import { fakeJobSites, fixture } from "./support/job-source-fixtures.js";

const query = (keyword: string, city = "", kind: JobSearchQuery["kind"] = "social"): JobSearchQuery => ({ keyword, city, kind });

async function search(id: string, asked: JobSearchQuery, replies: Parameters<typeof fakeJobSites>[0]) {
  const source = jobSearchSource(id)!;
  const sites = fakeJobSites(replies);
  const read = sites.fetcher.reader(source.hosts);
  return { source, sites, read, ...await source.search(asked, read) };
}

test("Tencent: the list has jobs and dates, opening one adds what it asks for", async () => {
  const { jobs, total, sites, source, read } = await search("tencent", query("product manager"),
    [["/Query?", fixture("tencent-list.json")], ["/ByPostId?", fixture("tencent-detail.json")]]);
  assert.equal(sites.asked[0]!.url.searchParams.get("keyword"), "产品经理", "a Chinese site is asked in Chinese");
  assert.equal(jobs.length, 3);
  assert.ok(total! >= 3);
  const [job] = jobs;
  assert.match(job!.url, /^https:\/\/careers\.tencent\.com\/jobdesc\.html\?postId=\d+$/u);
  assert.match(job!.updatedAt!, /^2026-/u);
  assert.equal(job!.company, "腾讯");
  assert.equal(job!.complete, false);
  const { text, complete } = await source.detail!(job!, read);
  assert.ok(complete);
  assert.match(text, /^岗位职责\n/u);
  assert.match(text, /\n任职要求\n/u);
  assert.ok(splitRequirementLines(text).required.length > 2, "the requirement rules read the headings");
});

test("Tencent: no match is an empty list, not a changed site", async () => {
  const { jobs, total } = await search("tencent", query("x"), [["/Query?", '{"Code":200,"Data":{"Count":0,"Posts":null}}']]);
  assert.deepEqual([jobs, total], [[], 0]);
});

test("ncss: asked by the code of the city, pay as stated, and one long line becomes a list", async () => {
  const { jobs, sites, source, read } = await search("ncss", query("产品", "深圳", "campus"),
    [["/jobslist/ajax/", fixture("ncss-list.json")], ["/detail.html", fixture("ncss-detail.html")]]);
  assert.deepEqual(sites.asked.map(({ url }) => [url.searchParams.get("areaCode"), url.searchParams.get("offset")]), [["440300", "1"], ["440300", "2"]]);
  assert.match(jobs[0]!.pay!, /^\d+(?:–\d+)?K\/月$/u);
  assert.match(jobs[0]!.location, /深圳$/u);
  const detail = await source.detail!(jobs[0]!, read);
  assert.equal(detail.location, "上海市浦东新区", "the page names the city");
  assert.match(detail.text, /\n2、产品路标规划/u);
  assert.doesNotMatch(detail.text, /扫码|投递简历|看了该职位/u);
});

test("Didi and Baidu: address of the job, its city and both parts of the text", async () => {
  const didi = await search("didi", query("产品"), [["/front/list", fixture("didi-list.json")]]);
  assert.match(didi.jobs[0]!.url, /^https:\/\/talent\.didiglobal\.com\/social\/p\/\d+$/u);
  assert.match(didi.jobs[0]!.text, /^岗位职责\n[\s\S]+\n任职要求\n/u);
  const baidu = await search("baidu", query("产品"), [["/social-list", fixture("baidu.html")]]);
  assert.equal(baidu.total, 1120);
  assert.equal(baidu.jobs[0]!.title, "消费产品/平台产品Leader", "the number behind the name is dropped");
  assert.match(baidu.jobs[0]!.url, /\/jobs\/detail\/SOCIAL\/516ed994-/u);
  const campus = await search("baidu", query("产品", "", "campus"), [["/jobs/list", fixture("baidu.html")]]);
  assert.equal(campus.sites.asked.length, 2, "internships and graduate jobs");
});

test("Workable is asked in English for a keyword and a city typed in Chinese", async () => {
  const { jobs, sites } = await search("workable", query("产品经理", "上海"), [["/api/v1/jobs", fixture("workable-search.json")]]);
  assert.deepEqual([...sites.asked[0]!.url.searchParams], [["query", "product manager"], ["location", "Shanghai"]]);
  assert.ok(jobs.every(({ company, url }) => company && url.startsWith("https://jobs.workable.com/")));
  assert.match(jobs[0]!.text, /Requirements\n/u);
  const remote = await search("workable", query("designer", "", "remote"), [["/api/v1/jobs", fixture("workable-search.json")]]);
  assert.equal(remote.sites.asked[0]!.url.searchParams.get("workplace"), "remote");
});

test("remote job sources keep the address, the end date and the pay they state", async () => {
  const himalayas = await search("himalayas", query("产品经理", "", "remote"), [["himalayas.app", fixture("himalayas.json")]]);
  assert.ok(himalayas.jobs.length > 0);
  for (const job of himalayas.jobs) {
    assert.match(job.url, /^https:\/\/himalayas\.app\//u);
    assert.ok(job.remote && job.updatedAt && job.closesAt);
  }
  const jobicy = await search("jobicy", query("marketing", "香港", "remote"), [["jobicy.com", fixture("jobicy.json")]]);
  assert.equal(jobicy.sites.asked[0]!.url.searchParams.get("geo"), "hong-kong");
  assert.ok(jobicy.jobs.some(({ pay }) => /^[A-Z]{3} [\d,]+–[\d,]+ \/ year$/u.test(pay ?? "")));
});

test("Hong Kong government: found by either name, open all year has no end date, residence is mentioned", async () => {
  const files: Parameters<typeof fakeJobSites>[0] = [["-tc.json", `\uFEFF${fixture("hk-government-tc.json")}`], ["-en.json", `\uFEFF${fixture("hk-government-en.json")}`]];
  for (const keyword of ["项目经理", "project manager"]) {
    const { jobs } = await search("hk-government", query(keyword, "香港"), files);
    assert.equal(jobs.length, 1, keyword);
    assert.match(jobs[0]!.title, /項目經理.+ \/ .+/u);
    assert.match(jobs[0]!.notice!, /永久性居民/u);
    assert.ok(jobs[0]!.closesAt);
  }
  const all = await search("hk-government", query("", "香港"), files);
  assert.equal(all.jobs.filter(({ closesAt }) => closesAt === null).length, 1);
});

test("a source that cannot answer a query is not asked", () => {
  const skipped = (keyword: string, city: string) => JOB_SEARCH_SOURCES
    .filter((source) => source.skip?.(query(keyword, city))).map(({ id }) => id).sort();
  assert.deepEqual(skipped("产品经理", "上海"), ["hk-government"]);
  assert.deepEqual(skipped("产品经理", "Singapore"), ["baidu", "didi", "hk-government", "ncss", "tencent"]);
  assert.deepEqual(skipped("裁缝", "香港"), ["himalayas", "jobicy", "ncss", "workable"], "no English word is known for it");
});

test("ncss: a city it cannot be asked for is said, a province works, and its false total is not shown", async () => {
  const source = jobSearchSource("ncss")!;
  assert.match(source.skip!(query("产品", "绍兴", "campus"))!, /可以改填省份/u);
  assert.equal(source.skip!(query("产品", "浙江", "campus")), undefined);
  const list = fixture("ncss-list.json");
  const { total, sites } = await search("ncss", query("运营实习", "浙江", "campus"), [["/jobslist/ajax/", list]]);
  assert.equal(total, null);
  assert.deepEqual(["jobName", "areaCode"].map((name) => sites.asked[0]!.url.searchParams.get(name)), ["运营", "330000"]);
  const intern = await search("ncss", query("实习", "", "campus"), [["/jobslist/ajax/", list]]);
  assert.equal(intern.sites.asked[0]!.url.searchParams.get("jobName"), "实习", "nothing else was asked for");
});

test("Didi: further pages are read only while there are more jobs", async () => {
  const list = JSON.parse(fixture("didi-list.json")) as { data: { total: number; items: Array<Record<string, unknown>> } };
  const [one] = list.data.items;
  list.data.total = 1_000;
  list.data.items = Array.from({ length: 100 }, (_, index) => ({ ...one, jdId: index }));
  const long = await search("didi", query("产品"), [["/front/list", JSON.stringify(list)]]);
  assert.deepEqual(long.sites.asked.map(({ url }) => url.searchParams.get("page")), ["1", "2", "3"], "not all ten");
  const short = await search("didi", query("产品"), [["/front/list", fixture("didi-list.json")]]);
  assert.equal(short.sites.asked.length, 1);
});

test("a changed site or a sign-in page is said to be that, not a lack of jobs", async () => {
  for (const { id } of JOB_SEARCH_SOURCES) {
    const answer = search(id, query("engineer", id === "hk-government" ? "香港" : ""), [["", "{}"]]);
    await assert.rejects(answer, /网站改版了/u, id);
  }
  await assert.rejects(search("didi", query("x"), [["", "<html>登录</html>"]]), /不是岗位数据/u);
});
