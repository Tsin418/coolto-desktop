// What a second set of real job pages got wrong, rebuilt with made-up content.
import assert from "node:assert/strict";
import test from "node:test";

import { jobsInOpenPage } from "../src/jd/page/open-page.js";
import { readJobPage } from "../src/jd/page/read-job-page.js";
import { readPastedPage } from "../src/jd/page/pasted-page.js";
import { readJdTextHints } from "../src/jd/requirement-lines.js";
import { isRoleName } from "../src/jd/posting-vocabulary.js";
import { titleOnLine } from "../src/jd/posting-identity.js";

const ZH = ["职位描述", "岗位职责", "1. 负责潮汐数据平台的方案设计和持续迭代", "任职要求", "1. 本科及以上学历，熟悉常见的数据结构"];
const EN = ["About the role", "You will build the tide tables.", "Requirements", "- 3 years with tide data", "- Clear written English"];
const paste = (...lines: string[]) => readPastedPage(lines.join("\n"));
const open = (url: string, title: string, lines: string[], links: Array<{ href: string; text: string }> = []) => jobsInOpenPage(
  { url, title, text: lines.join("\n"), headings: [], ogTitle: "", ogDescription: "", jobData: [] } as never,
  links.map((link) => ({ ...link, card: link.text, company: "" }))).job;
const MENU = ["首页", "职位", "校园", "登录/注册"];

test("a sign-in entry, a stuck label and the name of a major are never the employer", () => {
  for (const wrong of ["登录/注册", "登录 / 注册", "涉及领域政府/公共事业/非盈利机构", "所属行业政府/公共事业", "航空宇航科学与技术", "控制科学与工程"]) {
    const found = paste(...MENU, "潮汐平台工程师", wrong, "青岛", "1-3年", "分享", ...ZH, wrong, "相似职位", "运维工程师");
    assert.equal(found?.company ?? "", "", wrong);
    assert.notEqual(readJdTextHints(`潮汐平台工程师\n${wrong}\n${ZH.join("\n")}`).company, wrong);
  }
});

test("the year and season of a campus campaign are not part of the employer", () => {
  const job = open("https://tidefield.jobs.feishu.cn/campus/position/1/detail", "潮汐控制工程师 - 潮野航天2030届校园招聘", ["潮汐控制工程师", "青岛", ...ZH]);
  assert.equal(job?.company, "潮野航天");
  const article = paste("首页", "校招信息", "潮", "潮野视效2030届春季", "潮野视效2030届春季校园招聘", "已过期", "招聘公告", ...ZH, "返回列表", "校招推荐");
  assert.equal(article?.company ?? "", "潮野视效");
  const listed = paste("首页", "校招信息", "返回", "潮汐视效师", "青岛", ...ZH, "返回列表", "校招推荐", "1. 潮汐特效师（全职）", "另一家公司招聘中");
  assert.ok(!listed?.rawText.includes("另一家公司"));
  assert.ok(!/^1\./u.test(paste(...MENU, "潮汐招聘", "1. 潮汐视频制作师（全职）", "青岛", ...ZH, "相似职位")?.title ?? ""));
});

test("a recruiting site's title gives the employer however it is joined", () => {
  const moka = open("https://app.mokahr.com/social-recruitment/tidefield/1#/job/2", "潮野星辰 - 招聘", ["潮汐研发工程师", "全职|工程研发|青岛市", ...ZH]);
  assert.equal(moka?.company, "潮野星辰");
  const feishu = open("https://tidefield.jobs.feishu.cn/index/m/position/detail/1", "资深潮汐结构工程师 - 加入潮野科技", ["资深潮汐结构工程师", "青岛全职", ...ZH]);
  assert.deepEqual([feishu?.title, feishu?.company], ["资深潮汐结构工程师", "潮野科技"]);
  const board = open("https://www.liepin.com/job/1.shtml", "【青岛 潮汐工程师招聘】-潮野装载机有限公司青岛招聘信息-猎聘", ["潮汐工程师", "15-20k", ...ZH]);
  assert.equal(board?.company, "潮野装载机有限公司");
  const hunter = open("https://www.liepin.com/a/2.shtml", "【青岛 潮汐工程师招聘】-猎头顾问青岛招聘信息-猎聘", ["潮汐工程师", "15-20k", ...ZH]);
  assert.equal(hunter?.company, "");
});

test("a job platform, a list of openings and a menu of categories name no one", () => {
  const usa = open("https://www.usajobs.gov/job/1", "USAJOBS - Job Announcement", ["Tide Engineer", "Various Federal Government Agencies", ...EN,
    "Location", "Many vacancies in the following location:"]);
  assert.ok(!/usajobs|various/iu.test(usa?.company ?? ""));
  assert.ok(!/vacanc/iu.test(usa?.location ?? ""));
  const gone = open("https://apply.workable.com/tidefield/j/1/", "Tidefield - Current Openings",
    ["This job is no longer available.", "Careers at Tidefield", "Job Openings"], [{ href: "https://apply.workable.com/tidefield/j/2/", text: "Tide Manager" }]);
  assert.equal(gone, undefined);
  const list = open("https://jobs.jobvite.com/tidefield/job/1", "Tidefield Partners Careers", ["Tidefield Partners Careers", "The job listing no longer exists.",
    "Open Positions", "Tide Scientist\tQingdao"], [{ href: "https://jobs.jobvite.com/tidefield/job/2", text: "Tide Scientist" }]);
  assert.equal(list, undefined);
  assert.equal(titleOnLine("校招全职 | 管培生 | 博士/博士后 | 海外职位公告 | 校招实习 | 校园大使 | 宣讲行程"), undefined);
  assert.ok(!isRoleName("工作人员"));
  assert.ok(!isRoleName("学历要求"));
});

test("a column heading below \"职位名称\" is not the name of the job", () => {
  assert.equal(readJdTextHints(["潮野石化2030年招聘简章", "职位名称", "学历要求", "专业要求", ...ZH].join("\n")).title ?? "", "");
});

test("a title written behind \"Position:\" is the title without the label", () => {
  const found = paste("Skip to main content", "Menu", "Jobs", "Share", "Tide Director of Data", "About us", "We measure tides.",
    "Position: Tide Director of Data", "Location: Remote", ...EN, "Powered by Tidefield");
  assert.equal(found?.title, "Tide Director of Data");
});

test("a link that ends on another site with no job there is not read as a job", async () => {
  const landing = `<html><title>For Job Seekers</title><body><h1>Trying to apply for a job?</h1><h2>Requirements</h2>${"<p>Our software helps businesses organize their hiring process and host career pages.</p>".repeat(8)}</body></html>`;
  const deps = {
    lookup: async () => [{ address: "93.184.216.34" }],
    fetch: (async (url: string) => url.startsWith("https://tidefield.hiring.example.com")
      ? new Response(null, { status: 302, headers: { location: "https://www.vendor.example.org/job-seekers" } })
      : new Response(landing, { status: 200, headers: { "content-type": "text/html" } })) as typeof fetch,
  };
  await assert.rejects(readJobPage("https://tidefield.hiring.example.com/apply/abc", deps));
});

test("facts run together, a menu's offer to hire and a city stuck to a legal name are no part of it", () => {
  const stuck = paste("首页", "职位", "官网", "登录", "潮汐姿控工程师", "控制技术", "北京正式潮野航天2030届校园招聘", ...ZH);
  assert.ok(!/正式/u.test(stuck?.company ?? ""));
  const menu = paste("首页", "职位", "我要招人", "登录/注册", "潮汐质量工程师", "收藏", "**-**元", "青岛 市南区", ...ZH, "我要招人 >", "公司基本信息", "潮野冶金设备(江苏)有限公司");
  assert.equal(menu?.company, "潮野冶金设备(江苏)有限公司");
  const board = open("https://www.liepin.com/job/3.shtml", "【湖州 潮汐工程师招聘】-湖州潮野装载机有限公司湖州招聘信息-猎聘", ["潮汐工程师", "15-20k", ...ZH]);
  assert.equal(board?.company, "湖州潮野装载机有限公司");
});

test("the deadline of an article listed below the job is not the job's", async () => {
  const html = `<html><title>潮野视效2030届春季校园招聘</title><body><h1>潮野视效2030届春季校园招聘</h1>${ZH.map((line) => `<p>${line}</p>`).join("")}<h2>文章推荐</h2><p>另一家公司实习，网申截止2030年12月27日</p></body></html>`;
  const deps = {
    lookup: async () => [{ address: "93.184.216.34" }],
    fetch: (async () => new Response(html, { status: 200, headers: { "content-type": "text/html" } })) as typeof fetch,
  };
  const job = await readJobPage("https://tidefield.example.com/campus/1", deps);
  assert.ok(!job.rawText.includes("12月27日"));
});
