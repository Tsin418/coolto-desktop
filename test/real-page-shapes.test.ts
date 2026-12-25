// Layouts met on real job pages, rebuilt with made-up content.
import assert from "node:assert/strict";
import test from "node:test";

import { jobsInOpenPage } from "../src/jd/page/open-page.js";
import { readPastedPage } from "../src/jd/page/pasted-page.js";
import { whyNoJob } from "../src/jd/page/page-problem.js";
import { writesForSomebody } from "../src/jd/posting-employer.js";
import { readJdTextHints } from "../src/jd/requirement-lines.js";
import { splitPostings } from "../src/jd/several-postings.js";
import { isRoleName } from "../src/jd/posting-vocabulary.js";

const ZH = ["职位描述", "岗位职责", "1. 负责潮汐数据平台的方案设计和持续迭代", "任职要求", "1. 本科及以上学历，熟悉常见的数据结构"];
const EN = ["About the role", "You will build the tide tables.", "Requirements", "- 3 years with tide data", "- Clear written English"];
const paste = (...lines: string[]) => readPastedPage(lines.join("\n"));
const open = (url: string, title: string, lines: string[], jobData: string[] = []) => jobsInOpenPage(
  { url, title, text: lines.join("\n"), headings: [], ogTitle: "", ogDescription: "", jobData } as never, []).job;
const names = (job: { title: string; company: string; location: string } | undefined) => [job?.title, job?.company, job?.location];
const MENU = ["首页", "社招职位", "校招职位", "登录"];

test("a publish date, a menu word, a region and a stuck label are never the employer", () => {
  for (const wrong of ["发布于 2030-01-02", "Homepage", "Europe", "公司性质民营企业", "招贤纳士", "应届-"]) {
    const found = paste(...MENU, "潮汐平台工程师", wrong, "15-20K", wrong, "分享", ...ZH, "相似职位", "运维工程师");
    assert.equal(found?.company ?? "", "", wrong);
    assert.notEqual(readJdTextHints(`潮汐平台工程师\n${wrong}\n${ZH.join("\n")}`).company, wrong);
  }
});

test("the line above the bar of terms names the job, and the bar its city", () => {
  const lines = [...MENU, "急", "Tide Product Explorer", "分享", "全职 | 产品类/Product | 青岛市", "发布于 2030-01-02", "申请职位", ...ZH];
  assert.deepEqual(names(paste(...lines) as never), ["Tide Product Explorer", "", "青岛市"]);
  const job = open("https://app.mokahr.com/apply/tidefield/1#/job/2", "潮野社会招聘", lines);
  assert.deepEqual(names(job), ["Tide Product Explorer", "潮野", "青岛市"]);
  assert.ok(!job?.rawText.includes("校招职位"));
});

test("a recruiting system says in its page title whose job it is", () => {
  const job = open("https://tidefield.jobs.feishu.cn/index/position/1/detail", "资深潮汐算法（青岛） - 潮野数科-社会招聘",
    ["职位", "登录", "资深潮汐算法（青岛）", "推荐投递-技术类", "急招", "青岛社招全职技术本科及以上5-7 年", ...ZH]);
  assert.deepEqual(names(job), ["资深潮汐算法（青岛）", "潮野数科", "青岛"]);
});

test("a posting id line, a type line and a share line each stand below the job's name", () => {
  const id = paste(...MENU, "潮汐机电工程师-湖州", "湖州社招全职职位 ID：A1", ...ZH);
  assert.deepEqual([id?.title, id?.location], ["潮汐机电工程师-湖州", "湖州"]);
  const stacked = paste(...MENU, "潮汐存储工程师 - 底层架构", "杭州、北京", "正式", "研发 - 后端", "职位 ID：A2", ...ZH);
  assert.deepEqual([stacked?.title, stacked?.location], ["潮汐存储工程师 - 底层架构", "杭州、北京"]);
  const typed = paste(...MENU, "潮汐内容运营（方向甲）", "职位类型：内容运营", "工作地点：北京市，上海市", ...ZH);
  assert.deepEqual([typed?.title, typed?.location], ["潮汐内容运营（方向甲）", "北京市，上海市"]);
  const shared = paste(...MENU, "潮汐推理研发工程师-研发优化北京", "分享", "分享岗位", "点击复制", ...ZH);
  assert.deepEqual([shared?.title, shared?.location], ["潮汐推理研发工程师-研发优化", "北京"]);
  const campus = paste(...MENU, "潮汐软件工程师（后端方向）", "应届-校园招聘", "工作地点：北京市、成都市", "分享", ...ZH);
  assert.deepEqual([campus?.title, campus?.company, campus?.location], ["潮汐软件工程师（后端方向）", "", "北京市、成都市"]);
});

test("a heading that repeats the job as \"[全职]——公司招聘岗位\" gives both names", () => {
  const found = paste("职位信息", "就业指导", "实习岗位", "潮汐顾问/商务[全职]——潮野科技招聘潮汐顾问/商务",
    "收藏", "8k-12k|本科及以上|招聘 3人12-25 09:50 更新", "青岛市市南区", "投递简历", "职位详情", ...ZH.slice(1));
  assert.deepEqual([found?.title, found?.company, found?.location], ["潮汐顾问/商务", "潮野科技", "青岛市市南区"]);
});

test("a career site's own layouts in English", () => {
  const workday = paste("Skip to main content", "Sign In", "Search for Jobs", "Tide Policy Manager page is loaded", "Tide Policy Manager",
    "Apply", "remote type", "Office - Flexible", "locations", "Japan - Tokyo", "time type", "Full time",
    ...Array.from({ length: 30 }, (_, at) => `posted detail ${at}`), ...EN);
  assert.deepEqual([workday?.title, workday?.location], ["Tide Policy Manager", "Japan - Tokyo"]);
  const stacked = paste("Skip to main content", "English", "Back to all jobs", "(Junior) Tide Account Manager - DACH", "Munich", "Full-time",
    "Apply for this job", "Role Responsibilities: What you'll do", "Own a book of tide business.", "Role Requirements: What you need", "3 years with accounts");
  assert.deepEqual([stacked?.title, stacked?.location], ["(Junior) Tide Account Manager - DACH", "Munich"]);
  const team = paste("Skip to main content", "Career menu", "Share page", "SUPPORT · HELSINKI · HYBRID", "Tide Support Agent - Finnish Speaking",
    "Help reshape tides.", "Apply for this job", "About the Role!", "You help users.", "What We’re Looking For!", "You are fluent in Finnish.");
  assert.deepEqual([team?.title, team?.location], ["Tide Support Agent - Finnish Speaking", "Helsinki"]);
  const lever = paste("Privacy Notice", "This website uses cookies.", "Accept", "Tide Business Partner", "London, United KingdomAdministration /Full-Time /On-Site",
    "The Role", "You support the busiest people.", "What We Require", "Three years of support work.");
  assert.deepEqual([lever?.title, lever?.location], ["Tide Business Partner", "London, United Kingdom"]);
});

test("the page title of a job board is read the way that board writes it", () => {
  const lines = ["Back to jobs", "Tide Scientist", "Qingdao", ...EN, "Recruiters identify themselves as working on behalf of Tidefield."];
  for (const [url, title] of [["https://job-boards.greenhouse.io/tidefield/jobs/1", "Job Application for Tide Scientist at Tidefield"],
    ["https://jobs.lever.co/tidefield/1", "Tidefield - Tide Scientist"], ["https://jobs.ashbyhq.com/tidefield/1", "Tide Scientist @ Tidefield"],
    ["https://apply.workable.com/tidefield/j/1/", "Tide Scientist - Tidefield"], ["https://tidefield.recruitee.com/o/x", "Tidefield - Tide Scientist"]]) {
    assert.deepEqual(names(open(url!, title!, lines)).slice(0, 2), ["Tide Scientist", "Tidefield"], url);
  }
});

test("a code in front of a legal name on Workday is not part of the employer", () => {
  const data = JSON.stringify({ "@type": "JobPosting", title: "Tide Manager", hiringOrganization: { name: "300 Tidefield Japan Co., Ltd." }, description: "x" });
  const job = open("https://tidefield.wd1.myworkdayjobs.com/en-US/site/job/x_1", "Tide Manager", ["Tide Manager", "About Tidefield", ...EN], [data]);
  assert.equal(job?.company, "Tidefield");
});

test("labels of a page are no city", () => {
  for (const label of ["工作地点", "remote type", "工作年限"]) assert.notEqual(readJdTextHints(`潮汐工程师\n${label}\n${ZH.join("\n")}`).location, label);
});

test("one job is not taken for several, and a recruiter's menu is no sign of an agency", () => {
  assert.ok(isRoleName("iOS Developer"));
  assert.ok(!isRoleName("Experience building internal tools for developer platforms"));
  assert.deepEqual(splitPostings(["VP, Chief Operating Officer, Tides", "About the job", "- 8 years of operations",
    "Vice President, Chief Operating Officer, Tides", "Requirements", "- 8 years of operations"].join("\n")), []);
  assert.deepEqual(splitPostings(["iOS Developer", "Your space", "🚀 We reward tenure with a travel budget: €1.5k after 2 years.", "",
    "📚 We support growth with a €1500 annual learning budget."].join("\n")), []);
  assert.equal(writesForSomebody(["我是猎头", "我是招聘方"]), false);
  assert.equal(writesForSomebody(["They work on behalf of Tidefield."]), false);
  assert.equal(writesForSomebody(["We are hiring on behalf of our client."]), true);
});

test("a hidden phone number that asks to sign in is no sign-in wall", () => {
  const page = { title: "招聘", headings: [], hasPassword: false, hasScript: true, text: "联系人电话: 190****3775（登录后查看）\n负责设备调试。" + "其他说明。".repeat(60) };
  assert.equal(whyNoJob(page as never, new URL("https://campus.example.com/job/1")), "none");
});

test("a job page crowded with other jobs is read from its own data, with the pay at its head", () => {
  const description = "岗位职责：\n1.负责潮汐数据的整理和分析工作\n任职要求：\n1.本科及以上学历，熟悉常见工具";
  const data = JSON.stringify({ "@type": "JobPosting", title: "潮汐分析师", hiringOrganization: { name: "潮野数科有限公司" }, description });
  const other = (title: string) => [title, "【", "青岛", "】", "5-8k", "另一家科技有限公司", "职位描述", "岗位职责：", "1.负责另外一项完全不同的工作内容"];
  const job = open("https://board.example.com/job/1", "潮汐分析师", ["潮汐分析师", "10-15k", "青岛", "职位介绍", ...description.split("\n"),
    "招聘经理", ...other("销售顾问").slice(1), "招聘主管", "职位描述", "任职要求：", "1.熟悉招聘流程和渠道维护"], [data]);
  assert.equal(job?.title, "潮汐分析师");
  assert.ok(job.rawText.includes("10-15k"));
  assert.ok(!job.rawText.includes("销售顾问"));
});

test("two cards that follow one layout name no job", () => {
  const card = (title: string) => [title, "分享", "全职 | 产品类 | 青岛市"];
  assert.equal(paste(...MENU, ...card("Tide Explorer"), ...card("Harbor Explorer"), ...ZH)?.title ?? "", "");
});
