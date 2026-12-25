import assert from "node:assert/strict";
import { test } from "node:test";

import { createJobPageReading } from "../src/desktop/main/jd-library/job-page-reading.js";
import { companyOfSite } from "../src/jd/company-of-site.js";
import type { JobPage } from "../src/jd/page/job-page-types.js";

const saved = (sourceUrl: string, company: string | null) => ({ sourceUrl, company });

test("a new job of a company's own recruiting address takes the company of the saved ones", () => {
  for (const [before, now] of [
    ["https://app.mokahr.com/social-recruitment/fieldmoss/1001#/job/a1", "https://app.mokahr.com/campus-recruitment/fieldmoss/2002#/job/b2"],
    ["https://fieldmoss.jobs.feishu.cn/index/position/1/detail", "https://fieldmoss.jobs.feishu.cn/campus/position/2/detail"],
    ["https://fieldmoss.zhiye.com/custom/detail?jobAdId=1", "https://fieldmoss.zhiye.com/social/detail?jobAdId=2"],
    ["https://jobs.lever.co/fieldmoss/aa", "https://jobs.lever.co/fieldmoss/bb"],
    ["https://jobs.bytedance.com/experienced/position/1/detail", "https://jobs.bytedance.com/campus/position/2/detail"],
  ] as const) {
    assert.equal(companyOfSite(now, [saved(before, "田苔科技"), saved(before, null)]), "田苔科技", now);
  }
});

test("another company's address and addresses that many employers share give no name", () => {
  for (const [before, now] of [
    ["https://app.mokahr.com/social-recruitment/fieldmoss/1001#/job/a1", "https://app.mokahr.com/social-recruitment/other/1001#/job/a1"],
    ["https://fieldmoss.jobs.feishu.cn/index/position/1/detail", "https://other.jobs.feishu.cn/index/position/1/detail"],
    ["https://www.liepin.com/job/1.shtml", "https://www.liepin.com/job/2.shtml"],
    ["https://jobs.zhaopin.com/CC1.htm", "https://jobs.zhaopin.com/CC2.htm"],
    ["https://www.zhipin.com/job_detail/1.html", "https://www.zhipin.com/job_detail/2.html"],
    ["https://www.ncss.cn/student/jobs/1", "https://www.ncss.cn/student/jobs/2"],
    ["https://job.hfut.edu.cn/detail/1", "https://job.hfut.edu.cn/detail/2"],
    ["https://www.linkedin.com/jobs/view/1", "https://www.linkedin.com/jobs/view/2"],
    ["https://app.mokahr.com/about", "https://app.mokahr.com/about"],
    ["https://www.zhiye.com/a/1", "https://www.zhiye.com/a/2"],
    ["https://app.zhiye.com/a/1", "https://app.zhiye.com/a/2"],
    ["https://hire.jobs.feishu.cn/a/1", "https://hire.jobs.feishu.cn/a/2"],
    ["https://jobs.smartrecruiters.com/oneclick-ui/company/fieldmoss/publication/1", "https://jobs.smartrecruiters.com/oneclick-ui/company/other/publication/2"],
    ["https://jobs.smartrecruiters.com/ni/fieldmoss/1", "https://jobs.smartrecruiters.com/ni/other/2"],
    ["https://apply.workable.com/j/A1", "https://apply.workable.com/j/B2"],
    ["https://boards.greenhouse.io/embed/job_app?for=fieldmoss", "https://boards.greenhouse.io/embed/job_app?for=other"],
    ["https://app.mokahr.com.other.io/apply/fieldmoss/1", "https://app.mokahr.com/apply/fieldmoss/1"],
  ] as const) {
    assert.equal(companyOfSite(now, [saved(before, "田苔科技")]), null, now);
  }
});

test("saved jobs that disagree give no name; spelling apart does not count", () => {
  const link = "https://jobs.lever.co/fieldmoss/cc";
  assert.equal(companyOfSite(link, [saved(link, "田苔科技"), saved(link, "青橙数科")]), null);
  assert.equal(companyOfSite(link, [saved(link, "Field Moss"), saved(link, "fieldmoss")]), "Field Moss");
});

test("a link read without a company is filled from the saved jobs and says so; a read name stays", async () => {
  const link = "https://fieldmoss.jobs.feishu.cn/index/position/2/detail";
  const page = (company: string): JobPage => ({ sourceUrl: link, title: "数据分析师", company, location: "", rawText: "x", required: [], preferred: [] });
  const reading = (company: string, fails = false) => createJobPageReading({
    plain: async () => page(company), hidden: { read: async () => page("") },
    saved: async () => { if (fails) throw new Error("locked"); return [saved("https://fieldmoss.jobs.feishu.cn/index/position/1/detail", "田苔科技")]; },
  });
  const filled = await reading("").read(link);
  assert.deepEqual([filled.company, filled.companyFrom], ["田苔科技", "saved"]);
  const read = await reading("青橙数科").read(link);
  assert.deepEqual([read.company, read.companyFrom], ["青橙数科", undefined]);
  assert.equal((await reading("", true).read(link)).company, "");
});

test("capitals and what follows the address make no difference", () => {
  for (const [before, now] of [
    ["https://app.mokahr.com/social-recruitment/FieldMoss/1001?from=a#/job/a1", "https://APP.mokahr.com/apply/fieldmoss/2002?recommendCode=9#/job/b2"],
    ["https://fieldmoss.jobs.feishu.cn/index/position/1/detail?spread=X1", "https://FIELDMOSS.jobs.feishu.cn/index/position/2/detail"],
  ] as const) assert.equal(companyOfSite(now, [saved(before, "田苔科技")]), "田苔科技", now);
});

test("a posting for somebody else, or of another registered company, takes no name over", () => {
  const link = "https://app.mokahr.com/social-recruitment/fieldmoss/1001#/job/a1";
  const before = [saved(link, "田苔科技")];
  assert.equal(companyOfSite(link, before, "数据分析师\n岗位职责\n- 分析数据"), "田苔科技");
  assert.equal(companyOfSite(link, before, "数据分析师\n本岗位为客户代招\n岗位职责\n- 分析数据"), null);
  assert.equal(companyOfSite(link, before, "Data Analyst\nOur client is a bank\n- Analyse data"), null);
  assert.equal(companyOfSite(link, before, "数据分析师\n北京河谷软件有限公司\n上海青橙数科有限公司\n- 分析数据"), null);
  assert.equal(companyOfSite(link, before, "数据分析师\n北京田苔科技有限公司\n上海青橙数科有限公司\n- 分析数据"), "田苔科技");
});
