import assert from "node:assert/strict";
import test from "node:test";

import { jobUrlKey, sameJobUrl } from "../src/jd/duplicates.js";

test("one job opened on another day is the same job, whatever the site counts in its address", () => {
  for (const [first, second] of [
    ["https://www.zhipin.com/job_detail/3f1a9c0b2d7e1XB_29-1EFo~.html?lid=a1&securityId=zz&sessionId=", "https://www.zhipin.com/job_detail/3f1a9c0b2d7e1XB_29-1EFo~.html?ka=search_list_1&lid=b2"],
    ["https://www.liepin.com/job/1971234567.shtml?pgRef=c_pc&d_ckId=1&d_curPage=0", "https://www.liepin.com/job/1971234567.shtml?pgRef=other&d_ckId=2"],
    ["https://jobs.51job.com/shanghai/123456789.html?s=sou_sou_soulb&t=0_0&req=aa", "https://jobs.51job.com/shanghai/123456789.html?s=x&t=0_0&req=bb"],
    ["https://www.zhaopin.com/jobdetail/CC123456780J40123456789.htm?refcode=4019&preactionid=1", "https://www.zhaopin.com/jobdetail/CC123456780J40123456789.htm"],
    ["https://www.shixiseng.com/intern/inn_abcdefg?pcm=pc_SearchList", "https://www.shixiseng.com/intern/inn_abcdefg"],
    ["https://www.linkedin.com/jobs/view/3912345678/?eBP=aa&refId=1&trackingId=2&trk=f", "https://www.linkedin.com/jobs/view/3912345678/"],
    ["https://www.indeed.com/viewjob?jk=abcdef1234567890&tk=1&from=serp&vjs=3", "https://www.indeed.com/viewjob?jk=abcdef1234567890"],
  ] as const) assert.equal(sameJobUrl(first, second), true, first);
});

test("what names the job after the question mark still counts", () => {
  for (const [first, second] of [
    ["https://acme.example/detail.html?id=1024", "https://acme.example/detail.html?id=2048"],
    ["https://acme.example/position-detail-v2.html?jobId=7", "https://acme.example/position-detail-v2.html?jobId=8"],
    ["https://acme.example/careers/open?gh_jid=4012345", "https://acme.example/careers/open?gh_jid=4099999"],
    ["https://www.liepin.com/job/1971234567.shtml", "https://www.liepin.com/job/1971234568.shtml"],
  ] as const) assert.equal(sameJobUrl(first, second), false, first);
  assert.deepEqual([jobUrlKey(null), jobUrlKey("not an address"), sameJobUrl(null, null)], ["", "", false]);
});

test("an address built to be slow is not", () => {
  const started = performance.now();
  for (const part of ["1a".repeat(2_000), "1".repeat(4_000), `${"1a".repeat(90)}x`]) for (let time = 0; time < 500; time += 1) jobUrlKey(`https://x.example/${part}`);
  assert.ok(performance.now() - started < 3_000);
});
