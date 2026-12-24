import assert from "node:assert/strict";
import test from "node:test";

import { boardLinkOf } from "../src/jd/page/board-link.js";
import { boardAnswer, spelledLike } from "../src/jd/page/board-page.js";
import { jobsInOpenPage } from "../src/jd/page/open-page.js";
import { readJobPage } from "../src/jd/page/read-job-page.js";

// The links people copy from recruiting systems lead to pages that show nothing without a browser.
// The same system hands out the job as data; what is kept is the link the user gave.

function site(answers: Record<string, unknown>) {
  const asked: string[] = [];
  return { asked, deps: {
    lookup: async () => [{ address: "93.184.216.34" }],
    fetch: async (url: string) => {
      asked.push(url);
      const value = answers[url];
      if (value === undefined) return new Response("", { status: 404 });
      return typeof value === "string" ? new Response(value, { headers: { "content-type": "text/html" } })
        : new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });
    },
  } };
}
const ID = "7458d4e9-da2e-47bd-98cb-adfda43d42b2";
const asks = "<h3>Requirements</h3><ul><li>MIG welding</li><li>3 years of experience</li></ul>";
const REQUIRED = ["MIG welding", "3 years of experience"];

test("the link of one job is read from the public answer of its system", async () => {
  const cases: Array<[link: string, api: string, answer: unknown, names: [string, string, string]]> = [
    [`https://jobs.lever.co/kessler-tools/${ID}/apply?lever-source=x`, `https://api.lever.co/v0/postings/kessler-tools/${ID}?mode=json`,
      { id: ID, text: "Welder", hostedUrl: `https://jobs.lever.co/kessler-tools/${ID}`, categories: { location: "Leipzig" }, description: "<p>Kessler Tools makes drills.</p>",
        lists: [{ text: "Requirements", content: "<li>MIG welding</li><li>3 years of experience</li>" }] }, ["Welder", "Kessler Tools", "Leipzig"]],
    ["https://job-boards.greenhouse.io/kessler/jobs/55", "https://boards-api.greenhouse.io/v1/boards/kessler/jobs/55",
      { id: 55, title: "Welder", company_name: "Kessler Tools", location: { name: "Leipzig" }, absolute_url: "https://kessler.example/jobs?gh_jid=55", content: asks.replaceAll("<", "&lt;").replaceAll(">", "&gt;") },
      ["Welder", "Kessler Tools", "Leipzig"]],
    ["https://boards.greenhouse.io/embed/job_app?for=kessler&token=55", "https://boards-api.greenhouse.io/v1/boards/kessler/jobs/55",
      { id: 55, title: "Welder", company_name: "Kessler Tools", location: {}, absolute_url: "https://kessler.example/j", content: asks }, ["Welder", "Kessler Tools", ""]],
    ["https://jobs.smartrecruiters.com/KesslerTools/744000168857139-welder", "https://api.smartrecruiters.com/v1/companies/KesslerTools/postings/744000168857139",
      { id: "744000168857139", name: "Welder", company: { name: "Kessler Tools", identifier: "KesslerTools" }, location: { fullLocation: "Leipzig, Germany" }, releasedDate: "2026-12-01",
        jobAd: { sections: { companyDescription: { title: "Company", text: "<p>We make drills.</p>" }, qualifications: { title: "Qualifications", text: asks } } } }, ["Welder", "Kessler Tools", "Leipzig, Germany"]],
    ["https://apply.workable.com/kesslertools/j/81B46579FE/", "https://apply.workable.com/api/v1/widget/accounts/kesslertools?details=true",
      { name: "Kessler Tools", jobs: [{ title: "Clerk", shortcode: "AAA", url: "https://apply.workable.com/j/AAA", description: "" },
        { title: "Welder", shortcode: "81B46579FE", url: "https://apply.workable.com/j/81B46579FE", city: "Leipzig", country: "Germany", description: asks }] }, ["Welder", "Kessler Tools", "Leipzig, Germany"]],
    ["https://kessler.wd5.myworkdayjobs.com/en-US/Careers/job/Leipzig/Welder_JR1", "https://kessler.wd5.myworkdayjobs.com/wday/cxs/kessler/Careers/job/Leipzig/Welder_JR1",
      { jobPostingInfo: { title: "Welder", location: "Leipzig", externalUrl: "https://kessler.wd5.myworkdayjobs.com/x", jobDescription: `<p>Kessler builds drills.</p>${asks}` }, hiringOrganization: { name: "2100 Kessler DE" } },
      ["Welder", "Kessler", "Leipzig"]],
    [`https://ats.rippling.com/kessler/jobs/${ID}`, `https://api.rippling.com/platform/api/ats/v1/board/kessler/jobs/${ID}`,
      { uuid: ID, name: "Welder", companyName: "Kessler Tools", workLocations: ["Leipzig"], url: "https://ats.rippling.com/kessler/jobs/1", description: { company: "<p>About</p>", role: asks } }, ["Welder", "Kessler Tools", "Leipzig"]],
    ["https://careers.tencent.com/jobdesc.html?postId=21", "https://careers.tencent.com/tencentcareer/api/post/ByPostId?timestamp=1&postId=21&language=zh-cn",
      { Code: 200, Data: { PostId: "21", RecruitPostName: "Welder", LocationName: "Leipzig", PostURL: "http://careers.tencent.com/jobdesc.html?postId=21", Requirement: "1.MIG welding\r\n2.3 years of experience" } },
      ["Welder", "腾讯", "Leipzig"]],
  ];
  for (const [link, api, answer, names] of cases) {
    const { asked, deps } = site({ [api]: answer });
    const page = await readJobPage(link, deps);
    assert.deepEqual(asked, [api], link);
    assert.deepEqual([page.title, page.company, page.location], names, link);
    assert.deepEqual(page.required, REQUIRED, link);
    assert.equal(page.sourceUrl, link.replace("?lever-source=x", ""), "the link the user gave is kept");
    assert.doesNotMatch(page.rawText, /^## |<li>/mu);
  }
});

test("a job of Ashby is read from its page, and from the board when the page shows nothing", async () => {
  const link = `https://jobs.ashbyhq.com/kesslertools/${ID}`;
  const api = "https://api.ashbyhq.com/posting-api/job-board/kesslertools?includeCompensation=true";
  const empty = "<title>Jobs</title><div id=root></div><script src=a.js></script>";
  const board = { jobs: [{ id: "other", title: "Clerk", jobUrl: "https://jobs.ashbyhq.com/kesslertools/other", descriptionHtml: "" },
    { id: ID, title: "Welder", location: "Leipzig", secondaryLocations: [{ location: "Remote" }], jobUrl: link, descriptionHtml: `<p>Kessler Tools makes drills.</p>${asks}` }] };
  const page = await readJobPage(link, site({ [link]: empty, [api]: board }).deps);
  assert.deepEqual([page.title, page.company, page.location, page.required], ["Welder", "Kessler Tools", "Leipzig; Remote", REQUIRED]);
  const shown = site({ [link]: `<title>Welder - Kessler</title><h1>Welder</h1>${asks}`, [api]: board });
  await readJobPage(link, shown.deps);
  assert.deepEqual(shown.asked, [link], "the large answer of the whole board is not needed");
  await assert.rejects(readJobPage(link, site({ [link]: empty }).deps), /在浏览器里才会显示/u, "the reason of the page is what the user is told");
});

test("a board lists its jobs with company and place, and says when there are more", async () => {
  const jobs = (count: number) => ({ jobs: Array.from({ length: count }, (_, id) => (
    { id, title: `Welder ${id}`, company_name: "Kessler Tools", location: { name: "Leipzig" }, absolute_url: `https://kessler.example/jobs/${id}?gh_src=1` })) });
  const link = "https://job-boards.greenhouse.io/kessler";
  const api = "https://boards-api.greenhouse.io/v1/boards/kessler/jobs";
  const few = await readJobPage(link, site({ [api]: jobs(2) }).deps);
  assert.deepEqual(few.jobs?.[1], { title: "Welder 1", url: "https://kessler.example/jobs/1", company: "Kessler Tools", location: "Leipzig" });
  const many = await readJobPage(link, site({ [api]: jobs(450) }).deps);
  assert.equal(many.jobs?.length, 100);
  assert.match(many.notice ?? "", /只列出前面的一部分/u);
});

test("when the system does not know the job, its page is read as before", async () => {
  const link = "https://job-boards.greenhouse.io/kessler/jobs/55";
  const { asked, deps } = site({ [link]: "<h1>Welder</h1><p>Sorry, this job is no longer available.</p>" });
  await assert.rejects(readJobPage(link, deps), /已关闭或下线/u);
  assert.equal(asked.at(-1), link);
});

test("an address is only rewritten when it has the parts of that system", () => {
  for (const link of ["https://jobs.lever.co/", "https://www.lever.co/jobs/1", "https://boards.greenhouse.io/embed/job_board", "https://jobs.lever.co/a%2f..%2fb",
    "https://nvidia.wd5.myworkdayjobs.com/Careers", "https://careers.tencent.com/search.html", "https://lever.co.evil.example/x/1"]) {
    assert.equal(boardLinkOf(new URL(link)), undefined, link);
  }
});

test("the name of the company is spelled as the posting spells it", () => {
  assert.equal(spelledLike("huggingface", "At Hugging Face, we build tools."), "Hugging Face");
  assert.equal(spelledLike("databricks", "募集 - Databricks"), "Databricks");
  assert.equal(spelledLike("palantir", "Palantir's mission"), "Palantir");
  assert.equal(spelledLike("leverdemo", "We are hiring."), undefined);
  assert.equal(spelledLike("notion", "It is only a notion."), undefined);
});

test("a site that draws characters with its own font still lists its jobs", async () => {
  const link = "https://www.shixiseng.com/interns?keyword=x";
  const card = (id: string) => `<li><a href="/intern/inn_${id}?pcm=pc_SearchList">产品实习&#xea70【&#xf4a5&#xf4a4】</a></li>`;
  const page = await readJobPage(link, site({ [link]: `<title>实习</title><ul>${card("gkcnnkyzdx")}${card("srfaxrabv1")}${card("nvtez6e6x2")}</ul>` }).deps);
  assert.deepEqual(page.jobs?.map(({ title }) => title), ["产品实习生", "产品实习生", "产品实习生"]);
});

test("filters of the same list are not jobs", async () => {
  const link = "https://careers.fieldmoss.io/jobs";
  const job = (id: number) => `<li><a href="/jobs/${id}">${["Planner", "Machine Fitter", "Lab Technician"][id]}</a></li>`;
  const filters = ["All", "Remote engineer", "Hybrid engineer", "On-site engineer"].map((name, at) => `<li><a href="/jobs?workplaceType=${at}">${name}</a></li>`).join("");
  const page = await readJobPage(link, site({ [link]: `<title>Jobs</title><ul>${filters}${job(0)}${job(1)}${job(2)}</ul>` }).deps);
  assert.deepEqual(page.jobs?.map(({ title }) => title), ["Planner", "Machine Fitter", "Lab Technician"]);
});

test("one address that is no address does not cost the other jobs", () => {
  const open = { url: "https://a.example/jobs", title: "招聘", metaDescription: "", ogTitle: "", ogDescription: "", text: "全部职位", textTruncated: false, formFields: [], headings: [], jobData: [] };
  const link = (href: string, text: string) => ({ href, text, card: text, company: "" });
  const good = ["前端工程师", "数据分析师", "产品经理"].map((name, at) => link(`https://a.example/job/${1001 + at}`, name));
  for (const odd of ["https://user@b.example/x", "https://", `https://a.example/${"x".repeat(5_000)}`]) {
    assert.equal(jobsInOpenPage(open, [...good, link(odd, "其他")]).jobs.length, 3, odd.slice(0, 40));
  }
  const answer = JSON.stringify([{ hostedUrl: "https://", text: "Planner" }, { hostedUrl: "https://jobs.lever.co/a/1", text: "Welder" }]);
  assert.equal(boardAnswer(answer, new URL("https://api.lever.co/v0/postings/%ZZ")).title, "Welder");
});
