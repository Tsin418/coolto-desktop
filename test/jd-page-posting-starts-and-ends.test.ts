import assert from "node:assert/strict";
import test from "node:test";

import { readJobPage } from "../src/jd/page/read-job-page.js";

// A web page is read from the name of the job to the application form or the list of other jobs.
// Buttons above or inside the description, prose that names a phone, and a heading of the menu or
// of the form do not cut it short.

const LINK = "https://careers.fieldmoss.io/jobs/data-engineer";
const read = (body: string) => readJobPage(LINK, {
  lookup: async () => [{ address: "93.184.216.34" }],
  fetch: async () => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }),
});
const list = (...items: string[]) => `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
const INTRO = "<p>Acme builds tools for growers and their very long supply chains across the whole of Europe and beyond.</p>";

test("an apply button above the description, with share links below it, does not end the posting", async () => {
  const page = await read(`<title>Data Engineer - Acme</title><h1>Data Engineer</h1><p>Berlin, Germany</p>
    <div><a class="btn" href="/apply">Apply now</a></div>
    <ul class="share-links"><li><a href="mailto:?subject=Job">Email</a></li><li><a href="https://linkedin.com/share">LinkedIn</a></li></ul>
    ${INTRO}<h2>Requirements</h2>${list("5+ years of SQL", "Python")}`);
  assert.deepEqual(page.required, ["5+ years of SQL", "Python"]);
});

test("a description that speaks of phones right below the apply button is read", async () => {
  const page = await read(`<title>Mobile Engineer - Acme</title><h1>Mobile Engineer</h1><p>Berlin, Germany</p>
    <div><a class="btn" href="/apply">Apply for this job</a></div>
    <p>Acme makes the smartphone app that two million growers open every single morning before they go out to their fields.</p>
    <h2>Requirements</h2>${list("Kotlin", "Swift")}`);
  assert.deepEqual(page.required, ["Kotlin", "Swift"]);
});

test("a Chinese page with 立即申请 / 收藏 / 分享 and 手机扫码 above the description is read", async () => {
  const page = await read(`<title>数据工程师 - 青橙数科</title><h1>数据工程师</h1><p>上海 · 3-5年 · 本科</p>
    <div class="ops"><a>立即申请</a><a>收藏</a><a>分享</a></div><div>微信扫码，手机查看职位</div>
    <h3>岗位职责</h3><p>1、负责数据平台建设</p><p>2、参与数据治理</p><h3>任职要求</h3><p>1、本科及以上学历</p><p>2、熟悉Spark</p>`);
  assert.deepEqual(page.required, ["负责数据平台建设", "参与数据治理", "本科及以上学历", "熟悉Spark"]);
});

test("a button in the middle of a posting does not hide the requirements below it", async () => {
  const page = await read(`<title>Data Engineer - Acme</title><h1>Data Engineer</h1>${INTRO}
    <h2>What you'll do</h2>${list("Own the pipeline")}
    <div><a class="btn" href="/apply">Apply now</a></div><p>Questions? Send an email to jobs@acme.example</p>
    <h2>Requirements</h2>${list("5+ years of SQL", "Python")}`);
  assert.deepEqual(page.required, ["Own the pipeline", "5+ years of SQL", "Python"]);
});

test("an <h1> below a posting of short lines does not throw the posting away", async () => {
  const page = await read(`<title>Data Engineer - Acme</title><div><h2>Data Engineer</h2><p>Berlin</p>
    <h3>Requirements</h3>${list("SQL", "Python", "Airflow", "dbt")}<h1>Apply for this job</h1><form><label>Name</label></form></div>`);
  assert.deepEqual(page.required, ["SQL", "Python", "Airflow", "dbt"]);
});

test("the name of the site in an <h1> of the menu does not move the start to the company profile", async () => {
  const page = await read(`<title>数据工程师 - 青橙数科</title><nav class="navbar"><h1 class="logo"><a href="/">青橙数科</a></h1><a href="/jobs">职位</a></nav>
    <div class="job"><h2>数据工程师</h2><p>上海 · 3-5年 · 本科</p><h3>岗位职责</h3><p>1、负责数据平台建设</p><p>2、参与数据治理</p>
    <h3>任职要求</h3><p>1、本科及以上学历</p><p>2、熟悉Spark</p><h3>公司介绍</h3><p>青橙数科成立于2015年，是一家金融科技公司。</p></div>`);
  assert.deepEqual(page.required, ["负责数据平台建设", "参与数据治理", "本科及以上学历", "熟悉Spark"]);
});
