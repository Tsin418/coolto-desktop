import assert from "node:assert/strict";
import test from "node:test";

import { englishPlace, placeMatch, regionOf } from "../src/job-search/cities.js";
import { followed, withReading } from "../src/job-search/followed-companies.js";
import { foundJob } from "../src/job-search/found-job.js";
import { jobSiteLinks } from "../src/job-search/job-sites.js";
import { englishKeyword, keywordScore } from "../src/job-search/keywords.js";
import { matchJobs } from "../src/job-search/match.js";
import type { FoundJob } from "../src/job-search/types.js";

const NOW = Date.parse("2026-12-24T00:00:00Z");
let next = 0;
const job = (title: string, more: Partial<FoundJob> = {}): FoundJob => ({
  ...foundJob(more.source ?? "tencent", more.sourceName ?? "腾讯招聘", {
    externalId: next += 1, title, company: "青禾", location: "上海", url: `https://example.com/${next}`, text: "", updatedAt: "2026-12-20",
  })!, ...more,
});
const titles = (jobs: FoundJob[], filter: Parameters<typeof matchJobs>[1]) => matchJobs(jobs, filter, NOW).map((found) => found.job.title);

test("a city is the same place in Chinese and English", () => {
  for (const [location, city, expected] of [
    ["Shenzhen, Guangdong Province, China", "深圳", "city"], ["北京市,上海市", "Shanghai", "city"], ["香港", "Hong Kong", "city"],
    ["广东", "深圳", "wide"], ["全国", "成都", "wide"], ["", "深圳", "wide"], ["Guangdong, China", "广州", "wide"],
    ["Dallas, Texas", "上海", "none"], ["浙江省杭州市", "深圳", "none"], ["江苏", "深圳", "none"], ["绍兴市越城区", "绍兴", "city"],
    ["Beijing", "上海、北京", "city"], ["任何地方", "", "city"],
  ] as const) assert.equal(placeMatch(location, city), expected, `${location} / ${city}`);
  assert.deepEqual(["深圳", "Hong Kong", "新加坡", "绍兴", "Lisbon", ""].map(regionOf), ["mainland", "hongkong", "overseas", "mainland", "overseas", "any"]);
  assert.equal(englishPlace("西安"), "Xi'an");
});

test("a place that names another region is not near the wanted one", () => {
  for (const [location, city, expected] of [
    ["China", "新加坡", "none"], ["中国", "伦敦", "none"], ["Taicang, Jiangsu, China", "深圳", "none"], ["Zhejiang, China", "北京", "none"],
    ["Jiangsu Province, China", "南京", "wide"], ["China", "深圳", "wide"], ["Hanoi, Vietnam (Remote)", "上海", "none"],
    ["United States - Remote", "上海", "none"], ["Remote", "上海", "wide"], ["Hong Kong", "澳门", "none"],
  ] as const) assert.equal(placeMatch(location, city), expected, `${location} / ${city}`);
});

test("a province, a country, a district and several cities are understood as typed", () => {
  for (const [location, city, expected] of [
    ["深圳市", "广东", "city"], ["Shenzhen, China", "广东省", "city"], ["杭州市", "广东", "none"], ["全国", "广东", "wide"],
    ["深圳市", "广东省深圳市南山区", "city"], ["广州市", "广东省深圳市南山区", "none"], ["Tokyo, Japan", "日本", "city"], ["北京市", "日本", "none"],
    ["深圳市", "上海 深圳", "city"], ["北京市", "上海 深圳", "none"], ["成都市", "全国", "city"],
  ] as const) assert.equal(placeMatch(location, city), expected, `${location} / ${city}`);
  assert.deepEqual(["澳门", "广东", "日本", "全国", "New York"].map(regionOf), ["mainland", "mainland", "overseas", "any", "overseas"]);
});

test("spelling variants of one role are one role", () => {
  for (const [keyword, title] of [["前端", "Front-End Engineer"], ["前端", "Front End Developer"], ["后端", "Back-end Engineer"],
    ["全栈", "Fullstack Engineer"], ["电商", "Ecommerce Manager"], ["HR", "人力资源经理"], ["Java开发", "Java Developer"]] as const) {
    assert.ok(keywordScore(keyword, title, "") >= 90, `${keyword} / ${title}`);
  }
  assert.equal(keywordScore("go", "Google Ads", ""), 0);
  assert.equal(englishKeyword("前端开发工程师"), "frontend engineer");
});

test("a role is searched in the language of the site and scored in both", () => {
  assert.deepEqual(["AI产品经理", "高级数据分析师", "裁缝", "iOS"].map(englishKeyword), ["ai product manager", "senior data analyst", undefined, "iOS"]);
  const score = (keyword: string, title: string, text = "") => keywordScore(keyword, title, text);
  assert.equal(score("产品经理", "Senior Product Manager"), 100);
  assert.equal(score("Product Manager", "高級產品經理"), 100, "traditional characters too");
  assert.equal(score("ai", "Email Manager", "send email"), 0, "a word, not three letters of another one");
  assert.ok(score("产品经理", "产品运营") > score("产品经理", "软件工程师", "与产品经理合作"));
  assert.equal(score("产品经理", "软件工程师", "写代码"), 0);
});

test("results are ordered by how well they fit, then by date, without closed or foreign ones", () => {
  const jobs = [
    job("产品运营"), job("产品经理（旧）", { updatedAt: "2026-06-01T00:00:00.000Z" }), job("AI 产品经理"),
    job("产品经理（广东）", { location: "广东" }), job("产品经理（伦敦）", { location: "London" }),
    job("产品经理（已截止）", { closesAt: "2026-12-01T00:00:00.000Z" }), job("财务经理"), job("产品经理实习生"),
  ];
  assert.deepEqual(titles(jobs, { keyword: "产品经理", city: "上海", kind: "social" }), ["AI 产品经理", "产品经理（旧）", "产品运营"]);
  assert.deepEqual(titles(jobs, { keyword: "产品经理", city: "深圳" }), ["产品经理（广东）"], "a province is kept and marked as unsure");
  assert.deepEqual(titles(jobs, { keyword: "实习", city: "", kind: "social" }), ["产品经理实习生"], "asked for by name");
  assert.deepEqual(titles([job("设计师", { remote: true, location: "APAC" }), job("设计师")], { keyword: "设计师", city: "上海", kind: "remote" }), ["设计师"]);
});

test("one job on two sites is one result that names both", () => {
  const listed = job("产品经理", { sourceName: "Workable", source: "workable", complete: true });
  const again = job("产品 经理", { sourceName: "Greenhouse", source: "greenhouse/x", complete: false });
  const elsewhere = job("产品经理", { location: "北京" });
  const found = matchJobs([again, listed, elsewhere], { keyword: "产品经理", city: "" }, NOW);
  assert.equal(found.length, 2);
  assert.deepEqual(found.find(({ job: { id } }) => id === listed.id)?.alsoOn, ["Greenhouse"]);
});

test("a followed company marks only what appeared since the first look", () => {
  const filter = { keyword: "产品经理", city: "" };
  const [first, second, other] = [job("产品经理 A"), job("产品经理 B"), job("会计")];
  const read = (jobs: FoundJob[], partial = false) => ({ company: "青禾", jobs, total: jobs.length, partial });
  const start = followed({ id: "greenhouse/x", provider: "greenhouse", sourceKey: "x", company: "青禾" }, "2026-12-24T00:00:00.000Z");
  const one = withReading(start, read([first, other]), filter, new Date(NOW));
  assert.deepEqual([one.jobs.length, one.newIds], [1, []], "what was there before is not new");
  const two = withReading(one, read([first, second, other]), filter, new Date(NOW));
  assert.deepEqual(two.newIds, [second.id]);
  assert.deepEqual(withReading(two, read([first, second, other]), filter, new Date(NOW)).newIds, [second.id], "new until it was looked at");
  assert.deepEqual(withReading(two, read([first, other]), filter, new Date(NOW)).newIds, [], "a closed job is not new");
  const wider = withReading({ ...two, newIds: [] }, read([first, second, other]), { keyword: "会计", city: "" }, new Date(NOW));
  assert.deepEqual([wider.jobs.length, wider.newIds], [1, []], "other words do not make an old job new");
  const asked = withReading(start, read([first], true), filter, new Date(NOW));
  assert.deepEqual(withReading(asked, read([other], true), { keyword: "会计", city: "" }, new Date(NOW)).newIds, [], "a board asked for other words");
});

test("a company with many fitting jobs says how many, and a new one is always listed", () => {
  const filter = { keyword: "产品经理", city: "" };
  const many = Array.from({ length: 70 }, (_, index) => job(`产品经理 ${index}`));
  const read = (jobs: FoundJob[]) => ({ company: "青禾", jobs, total: jobs.length, partial: false });
  const start = followed({ id: "greenhouse/x", provider: "greenhouse", sourceKey: "x", company: "青禾" }, "2026-12-24T00:00:00.000Z");
  const before = withReading(start, read(many), filter, new Date(NOW));
  assert.deepEqual([before.jobs.length, before.fitting, before.newIds.length], [60, 70, 0]);
  // The oldest date puts it last among equals.
  const added = job("产品经理 新", { updatedAt: "2026-01-01T00:00:00.000Z" });
  const after = withReading(before, read([...many, added]), filter, new Date(NOW));
  assert.deepEqual([after.jobs[0]!.id, after.newIds, after.fitting], [added.id, [added.id], 71]);
});

test("job sites open with the keyword, and with the city when its code is known", () => {
  const links = (keyword: string, city: string, kind: "social" | "campus" | "remote" = "social") =>
    Object.fromEntries(jobSiteLinks({ keyword, city, kind }).map((link) => [link.id, link]));
  const shenzhen = links("产品经理", "深圳");
  assert.equal(shenzhen.boss!.url, "https://www.zhipin.com/web/geek/jobs?query=%E4%BA%A7%E5%93%81%E7%BB%8F%E7%90%86&city=101280600");
  assert.equal(new URL(shenzhen["51job"]!.url).searchParams.get("jobArea"), "040000");
  assert.equal(new URL(shenzhen.zhaopin!.url).searchParams.get("jl"), "765");
  assert.equal(shenzhen.jobsdb, undefined, "JobsDB is about Hong Kong");
  const unknown = links("产品经理", "绍兴");
  assert.deepEqual([unknown.boss!.cityFilled, new URL(unknown.boss!.url).searchParams.get("city")], [false, null]);
  assert.equal(new URL(links("产品经理", "香港").jobsdb!.url).searchParams.get("keywords"), "product manager");
  assert.deepEqual(Object.keys(links("designer", "", "remote")), ["linkedin", "indeed"]);
  for (const link of Object.values({ ...shenzhen, ...unknown })) assert.match(link.url, /^https:\/\//u);
});

test("two openings of one company with the same title and city are two jobs", () => {
  const own = [job("产品经理"), job("产品经理")];
  assert.equal(matchJobs(own, { keyword: "产品经理", city: "上海" }, NOW).length, 2);
  const elsewhere = job("产品经理", { source: "ncss", sourceName: "国家大学生就业服务平台" });
  assert.equal(matchJobs([...own, elsewhere], { keyword: "产品经理", city: "上海" }, NOW).length, 2, "but another site repeats one of them");
});

test("a followed company shows a role by the name of the job, and a skill wherever it is named", () => {
  const page = { company: "青禾", total: 2, partial: false,
    jobs: [job("解决方案工程师", { text: "与产品经理一起工作，会写 Rust。" }), job("产品经理", { text: "负责规划。" })] };
  const start = followed({ id: "greenhouse/x", provider: "greenhouse", sourceKey: "x", company: "青禾" }, "2026-12-24T00:00:00.000Z");
  const titles = (keyword: string) => withReading(start, page, { keyword, city: "" }, new Date(NOW)).jobs.map(({ title }) => title);
  assert.deepEqual(titles("产品经理"), ["产品经理"]);
  assert.deepEqual(titles("Product Manager"), ["产品经理"]);
  assert.deepEqual(titles("Rust"), ["解决方案工程师"]);
  assert.equal(titles("").length, 2);
});
