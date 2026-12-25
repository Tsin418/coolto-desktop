import assert from "node:assert/strict";
import { test } from "node:test";

import { createJobPageReading } from "../src/desktop/main/jd-library/job-page-reading.js";
import type { JobPage } from "../src/jd/page/job-page-types.js";
import { readJobPage } from "../src/jd/page/read-job-page.js";
import { JOB_PAGE_PROBLEMS, NoJobOnPageError, type JobPageProblem } from "../src/jd/page/page-problem.js";

const LINK = "https://app.mokahr.com/social-recruitment/fieldmoss/1001#/job/a1";
const page: JobPage = { sourceUrl: LINK, title: "数据分析师", company: "", location: "", rawText: "x", required: ["a"], preferred: [] };
const no = (problem: JobPageProblem) => async (): Promise<JobPage> => { throw new NoJobOnPageError(problem, { url: LINK, title: "", text: "" }); };

function reading(plain: (url: string) => Promise<JobPage>, hidden = async (_url: string, _signal: AbortSignal) => page) {
  const log = { hidden: 0, told: 0 };
  const one = createJobPageReading({ plain, hidden: { read: (url, signal) => { log.hidden += 1; return hidden(url, signal); } } });
  return { one, log, read: () => one.read(LINK, () => { log.told += 1; }) };
}

test("only a page that needs a browser is opened in the background, and the user is told", async () => {
  const script = reading(no("script"));
  assert.equal((await script.read()).title, "数据分析师");
  assert.deepEqual(script.log, { hidden: 1, told: 1 });
  const plain = reading(async () => page);
  await plain.read();
  assert.deepEqual(plain.log, { hidden: 0, told: 0 });
});

test("a site that sends a visitor without cookies round and round is opened in the background", async () => {
  let hops = 0;
  const one = reading((url) => readJobPage(url, {
    lookup: async () => [{ address: "93.184.216.34" }],
    fetch: async () => { hops += 1; return new Response(null, { status: 302, headers: { location: "/apply/fieldmoss/1001" } }); },
  }));
  assert.equal((await one.read()).title, "数据分析师");
  assert.ok(hops > 1);
  assert.equal(one.log.hidden, 1);
});

test("a sign-in, a check, a closed job or no connection is not tried again", async () => {
  for (const problem of ["login", "captcha", "closed", "size", "none"] as const) {
    const one = reading(no(problem));
    await assert.rejects(one.read(), new RegExp(JOB_PAGE_PROBLEMS[problem].slice(0, 8), "u"));
    assert.deepEqual(one.log, { hidden: 0, told: 0 }, problem);
  }
  const offline = reading(async () => { throw new Error("无法连接到这个网站"); });
  await assert.rejects(offline.read(), /无法连接/u);
  assert.equal(offline.log.hidden, 0);
});

test("stopping ends the plain request and the background page alike", async () => {
  const waits = (signal: AbortSignal) => new Promise<JobPage>((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  const first = createJobPageReading({ plain: (_url, deps) => waits(deps!.signal!), hidden: { read: async () => page } });
  const plain = assert.rejects(first.read(LINK), /已取消读取/u);
  first.stop();
  await plain;
  const second = reading(no("script"), (_url, signal) => waits(signal));
  const hidden = assert.rejects(second.read(), /已取消读取/u);
  await new Promise((resolve) => setImmediate(resolve));
  second.one.stop();
  await hidden;
});
