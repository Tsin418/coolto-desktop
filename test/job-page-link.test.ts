import assert from "node:assert/strict";
import test from "node:test";

import { readJobPage } from "../src/jd/page/read-job-page.js";
import { jobInOpenPage } from "../src/jd/page/open-page-job.js";
import { normalizeJdSourceUrl } from "../src/jd/source.js";
import { findDuplicateJd } from "../src/jd/duplicates.js";
import { readHtmlPage } from "../src/net/html-page.js";
import { PUBLIC_HTTPS_MAX_BYTES } from "../src/net/fetch-public-https-text.js";

const LINK = "https://careers.fieldmoss.io/jobs/data-engineer";
type Answer = string | { status?: number; location?: string; type?: string; body?: string };

function site(pages: Record<string, Answer>) {
  const asked: string[] = [];
  return {
    asked,
    deps: {
      lookup: async () => [{ address: "93.184.216.34" }],
      fetch: async (url: string) => {
        asked.push(url);
        const answer = pages[url.replace(/#.*$/u, "")] ?? { status: 404 };
        const { status = 200, location, type = "text/html; charset=utf-8", body = "" } = typeof answer === "string" ? { body: answer } : answer;
        return new Response(status >= 300 && status < 400 ? null : body,
          { status, headers: { "content-type": type, ...(location ? { location } : {}) } });
      },
    },
  };
}
const read = (body: Answer, url = LINK) => readJobPage(url, site({ [url]: body }).deps);
const names = ({ title, company, location }: Awaited<ReturnType<typeof readJobPage>>) => [title, company, location];
const list = (...items: string[]) => `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
const data = (value: unknown) => `<script type="application/ld+json">${JSON.stringify(value)}</script>`;

test("a career page gives the job without the menu, the cookie question and the other jobs", async () => {
  const page = await read(`<title>Data Engineer | Fieldmoss</title><nav><a href="/">Products</a></nav>
    <div id="onetrust-banner-sdk"><h3>Strictly necessary</h3>${list("Always active")}</div>
    <main><h1>Data Engineer</h1><p>Utrecht, Netherlands &middot; Hybrid</p><p>Fieldmoss helps growers water less.</p>
    <h2>What you&rsquo;ll do</h2>${list("Own the pipeline")}<h2>The skills that matter</h2>${list("Python", "SQL")}
    <h2>Would be lovely</h2>${list("Airflow")}<h2>Life at Fieldmoss</h2>${list("Friday lunch")}</main>
    <section class="similar-jobs"><h2>Similar jobs</h2>${list("<a href=/jobs/2>Analyst</a> 5 years of experience")}</section>`);
  assert.deepEqual(names(page), ["Data Engineer", "Fieldmoss", "Utrecht, Netherlands"]);
  assert.deepEqual([page.required, page.preferred, page.sourceUrl], [["Own the pipeline", "Python", "SQL"], ["Airflow"], LINK]);
  assert.equal(page.rawText.split("\n")[0], "Data Engineer");
  const head = await read(`<title>Welder - Kessler Tools</title><meta property="og:site_name" content="Kessler Tools"><h1>Welder</h1><h2>Requirements</h2>${list("MIG")}`);
  assert.deepEqual([head.company, head.rawText.split("\n").slice(0, 2)], ["Kessler Tools", ["Welder", "Kessler Tools"]], "the approval card compares the name with this text");
  assert.doesNotMatch(page.rawText, /Analyst|Always active|Products|##/u);
});

test("a Chinese page with styled words and a company box keeps whole sentences", async () => {
  const page = await read(`<title>【苏州 薪酬经理招聘】_衡岳机械招聘信息-找才网</title><header><a>找才网</a></header>
    <div><span>薪酬经理</span><span>18-25k·13薪</span></div><div><span>苏州-工业园区</span><span>5-10年</span></div>
    <h3>职位介绍</h3><div>岗位职责：<br>1、<span>负责</span><span>集团薪酬核算</span>；<br>任职要求：<br>1、本科；<br>2、有制造业经验优先</div>
    <aside><p>企业全称：苏州衡岳机械股份有限公司</p></aside>`);
  assert.deepEqual(names(page), ["薪酬经理", "苏州衡岳机械股份有限公司", "苏州-工业园区"]);
  assert.deepEqual([page.required, page.preferred], [["负责集团薪酬核算", "本科"], ["有制造业经验优先"]]);
});

test("structured data fills in what the page loads later, and is not believed against the page", async () => {
  const posting = { "@type": "JobPosting", title: "Data Engineer", hiringOrganization: { name: "Fieldmoss" },
    jobLocation: { address: { addressLocality: "Utrecht", addressCountry: "Netherlands" } },
    description: `<p>Tasks</p>${list("Own the pipeline")}<p><b>Requirements</b></p>${list("Python")}` };
  const later = await read(`<title>Careers</title>${data(posting)}<div id="root"></div><script src="a.js"></script>`);
  assert.deepEqual([...names(later), ...later.required], ["Data Engineer", "Fieldmoss", "Utrecht, Netherlands", "Own the pipeline", "Python"]);
  const template = data({ "@type": "JobPosting", title: "Job title", hiringOrganization: { name: "Company name" }, jobLocation: { address: { addressLocality: "City" } } });
  const shown = await read(`<title>Welder - Kessler Tools</title>${template}<h1>Welder</h1><p>Location: Munich</p><p>Kessler Tools makes drills.</p><h2>Requirements</h2>${list("MIG welding")}`);
  assert.deepEqual(names(shown), ["Welder", "Kessler Tools", "Munich"]);
  const headquarters = data({ ...posting, title: "Welder", description: "Welder" });
  assert.equal((await read(`<title>Welder</title>${headquarters}<h1>Welder</h1><p>Work location: Leipzig</p><h2>Requirements</h2>${list("MIG")}`)).location, "Leipzig");
});

test("a page without a job says why and what to do", async () => {
  for (const [body, message] of [
    ["<title>Careers</title><div id=root></div><noscript>You need to enable JavaScript</noscript><script src=a.js></script>", /只?在浏览器里才会显示.*内置浏览器.*粘贴/u],
    ["<title>Sign in</title><h1>Sign in to continue</h1><input type=password>", /登录.*粘贴/u],
    ["<title>安全验证</title><p>请完成验证后继续</p>", /人机验证.*粘贴/u],
    ["<h1>Data Engineer</h1><p>Sorry, this job is no longer available.</p>", /已关闭或下线.*粘贴/u],
    [`<h1>About us</h1><p>${"We make sensors. ".repeat(30)}</p>`, /没有在这个页面上认出岗位.*粘贴/u],
    [{ status: 404 }, /不存在.*404.*粘贴/u], [{ status: 403 }, /403.*内置浏览器.*粘贴/u],
    [{ type: "application/pdf", body: "%PDF" }, /不是网页/u],
    [`<h1>Welder</h1><h2>Requirements</h2>${list("MIG")}${"<p>x</p>".repeat(PUBLIC_HTTPS_MAX_BYTES / 8)}`, /网页过大.*粘贴/u],
  ] as Array<[Answer, RegExp]>) await assert.rejects(read(body), (error: Error) => message.test(error.message), String(message));
});

test("a table with label and value side by side names the job, not the label below", async () => {
  const cells = (...values: string[]) => `<tr>${values.map((value) => `<td>${value}</td>`).join("")}</tr>`;
  const page = await read(`<title>IT运维工程师_人才招聘_金枢化工</title><table>${cells("招聘岗位", "IT运维工程师", "招聘人数", "1人")}
    ${cells("工作地点", "南通", "发布日期", "2026-12-01")}${cells("岗位描述", "<p>任职资格：</p><p>1、大专及以上</p>")}</table><p>版权所有 金枢化工（南通）有限公司</p>`);
  assert.deepEqual([...names(page), page.required], ["IT运维工程师", "金枢化工", "南通", ["大专及以上"]]);
});

test("a closed job whose text is still there is read, with a warning", async () => {
  const page = await read(`<h1>Data Engineer</h1><p>This job has expired</p><h2>Requirements</h2>${list("SQL")}`);
  assert.match(page.notice ?? "", /已关闭或下线/u);
  assert.deepEqual(page.required, ["SQL"]);
});

test("a list of jobs is offered to choose from, also after a redirect", async () => {
  const jobs = ["Planner", "Machine Fitter", "Lab Technician"].map((title, index) => `<h2><a href="/jobs/${index}?utm_source=x">${title}</a></h2>`).join("");
  const page = await read(`<h1>Jobs</h1>${jobs}`);
  assert.deepEqual([page.rawText, page.jobs?.[1]], ["", { title: "Machine Fitter", url: "https://careers.fieldmoss.io/jobs/1" }]);
  const { deps } = site({ [LINK]: { status: 302, location: "/jobs" }, "https://careers.fieldmoss.io/jobs": jobs });
  assert.match((await readJobPage(LINK, deps)).notice ?? "", /原来的岗位可能已下线/u);
});

test("the public JSON of a job board gives the job and its page", async () => {
  const page = await read({ type: "application/json", body: JSON.stringify({ id: 1, title: "SRE", company_name: "Tallow Works", location: { name: "Toronto" },
    absolute_url: "https://boards.greenhouse.io/tallow/jobs/1?gh_src=a", content: `&lt;h3&gt;Requirements&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;Go&lt;/li&gt;&lt;/ul&gt;` }) });
  assert.deepEqual([...names(page), page.required, page.sourceUrl], ["SRE", "Tallow Works", "Toronto", ["Go"], "https://boards.greenhouse.io/tallow/jobs/1"]);
});

test("a job in a frame is read with one more checked request, never from a private address", async () => {
  const frame = (src: string) => `<title>Careers | Tallow</title><h1>Join us</h1><iframe src="${src}"></iframe><script></script>`;
  const board = "https://boards.greenhouse.io/embed/job_app?token=1";
  const open = site({ [LINK]: frame(board), [board]: `<h1>SRE</h1><h2>Requirements</h2>${list("Go")}` });
  const page = await readJobPage(LINK, open.deps);
  assert.deepEqual([page.title, page.required, page.sourceUrl], ["SRE", ["Go"], LINK]);
  for (const address of ["https://127.0.0.1/jobs", "https://10.0.0.5/jobs", "http://jobs.example.com/jobs"]) {
    const closed = site({ [LINK]: frame(address) });
    await assert.rejects(readJobPage(LINK, closed.deps), /粘贴/u);
    assert.deepEqual(closed.asked, [LINK]);
  }
  const redirected = site({ [LINK]: { status: 302, location: "https://10.0.0.5/admin" } });
  await assert.rejects(readJobPage(LINK, redirected.deps), /内网或本机/u);
  assert.deepEqual(redirected.asked, [LINK]);
});

test("tracking parameters are not kept, and two jobs of one program are two", () => {
  assert.equal(normalizeJdSourceUrl("https://a.com/job?id=7&utm_source=x&gh_src=1&spm=a.b"), "https://a.com/job?id=7");
  assert.equal(normalizeJdSourceUrl("https://a.com/job?q=a%20b"), "https://a.com/job?q=a%20b");
  const jd = (id: string, sourceUrl: string) => ({ id, title: id, company: null, rawText: id, sourceUrl });
  const same = (left: string, right: string) => Boolean(findDuplicateJd(jd("a", left), [jd("b", right)]));
  assert.equal(same("https://jobs.lever.co/a/1?lever-source=x", "https://jobs.lever.co/a/1/"), true);
  assert.equal(same("https://a.com/job?b=1&id=7", "https://www.a.com/job?id=7&b=1"), true);
  assert.equal(same("https://app.mokahr.com/r/4#/job/a", "https://app.mokahr.com/r/4#/job/b"), false);
  assert.equal(same("https://a.com/c?gh_jid=1", "https://a.com/c?gh_jid=2"), false);
});

test("the page open in the browser names its job by the same rules", () => {
  const open = (text: string, more = {}) => jobInOpenPage({ url: "https://a.com/job/7?utm_source=x", title: "测试工程师 - 云杉仓配", text, headings: ["测试工程师"],
    metaDescription: "", ogTitle: "", ogDescription: "", textTruncated: false, formFields: [], ...more });
  assert.deepEqual(open("测试工程师\n云杉仓配\n杭州\n任职要求\n1、熟悉接口测试\n云杉仓配是一家仓配公司"),
    { title: "测试工程师", company: "云杉仓配", location: "杭州", sourceUrl: "https://a.com/job/7", requirementLines: 1 });
  assert.equal(open("请先登录"), undefined);
});

test("a hostile page does not hold up the app", () => {
  for (const unit of ["<", "<a ", "<a \"", "<div>", "</div>", "<li>", "<script>", "<!--", "<span>a</span>", "<div class=\"location\">x"]) {
    const started = performance.now();
    readHtmlPage(unit.repeat(Math.ceil(PUBLIC_HTTPS_MAX_BYTES / unit.length)));
    assert.ok(performance.now() - started < 700, unit);
  }
});
