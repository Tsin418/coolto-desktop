import assert from "node:assert/strict";
import test from "node:test";

import type { JdFormInput } from "../src/jd/library-types.js";
import { BrowserJobCapture, type JobLibrary } from "../src/desktop/main/browser/browser-job-capture.js";

const URL_OF_JOB = "https://www.jobs.example/job/1001.html";
const TEXT = "数据分析师\n青橙数科\n杭州 · 20-30K\n岗位职责\n- 搭建指标体系\n- 产出周报\n任职要求\n- 熟悉 SQL\n- 3 年以上经验";
const snapshot = { url: URL_OF_JOB, title: "数据分析师_青橙数科招聘", metaDescription: "", ogTitle: "", ogDescription: "", text: TEXT,
  textTruncated: false, formFields: [], headings: ["数据分析师"], jobData: [] };
const LINES = ["搭建指标体系", "产出周报", "熟悉 SQL", "3 年以上经验"];

function setup(record: Partial<JdFormInput>) {
  // Copied as a whole page: longer than what the browser reads, with no company and no link.
  const saved: any = { id: "jd0", title: "数据分析师", company: null, location: null, sourceUrl: null,
    rawText: `首页 登录\n${TEXT}\n版权所有`, requirements: LINES.map((text) => ({ text, v2Importance: "must_have" })), ...record };
  const library = {
    listJds: async () => ({ items: [saved], nextCursor: null }),
    proposals: {
      prepareCreate: async () => assert.fail("nothing new is saved"), prepareUpdate: async () => assert.fail("nothing is overwritten"), execute: async () => assert.fail(),
      revise: async (_id: string, change: (form: JdFormInput) => Partial<JdFormInput>) => {
        const before = { title: saved.title, company: saved.company, location: saved.location, sourceUrl: saved.sourceUrl, rawText: saved.rawText, required: LINES, preferred: [] };
        Object.assign(saved, change(before));
        return { title: saved.title };
      },
    },
  } as unknown as JobLibrary;
  return { saved, capture: new BrowserJobCapture({ readPage: async () => ({ snapshot, links: [] }), readLink: async () => assert.fail(), library: async () => library }) };
}
const input = (readId: string, fill?: "missing" | "undo") => ({ readId, title: "数据分析师", company: "青橙数科", location: "杭州", ...(fill ? { fill } : {}) });

test("only what the saved job lacks is added from the page, and can be taken back", async () => {
  const { capture, saved } = setup({ location: "上海" });
  const view = await capture.read();
  assert.deepEqual(view.job?.saved, { jdId: "jd0", completes: false, fills: ["company", "sourceUrl"] });
  const raw = saved.rawText;
  assert.deepEqual(await capture.saveJob(input(view.readId, "missing")), { jdId: "jd0", title: "数据分析师", state: "filled", filled: ["company", "sourceUrl"] });
  assert.deepEqual([saved.company, saved.sourceUrl, saved.location, saved.rawText], ["青橙数科", URL_OF_JOB, "上海", raw]);
  assert.equal((await capture.saveJob(input(view.readId, "undo"))).state, "unfilled");
  assert.deepEqual([saved.company, saved.sourceUrl, saved.location], [null, null, "上海"]);
});

test("what the user wrote after filling stays when the filling is taken back", async () => {
  const { capture, saved } = setup({});
  const view = await capture.read();
  await capture.saveJob(input(view.readId, "missing"));
  saved.company = "青橙数字科技";
  await capture.saveJob(input(view.readId, "undo"));
  assert.deepEqual([saved.company, saved.sourceUrl], ["青橙数字科技", null]);
});

test("a complete record gets no button", async () => {
  const { capture } = setup({ company: "青橙数科", location: "杭州", sourceUrl: URL_OF_JOB });
  assert.equal((await capture.read()).job?.saved?.["fills" as never], undefined);
});
