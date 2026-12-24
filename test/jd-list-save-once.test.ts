import assert from "node:assert/strict";
import test from "node:test";

import { findDuplicateJd } from "../src/jd/duplicates.js";
import type { JdFormInput } from "../src/jd/library-types.js";
import type { JobPage } from "../src/jd/page/job-page-types.js";
import { saveJobLinks } from "../src/jd/page/save-job-links.js";

// The library answers as the real one does: likeness is found when a save is prepared, not when it is written.

const SITE = "https://jobs.example";
const TEXT = "数据分析师\n青橙数科\n任职要求\n- 本科及以上学历\n- 熟悉 SQL\n- 3 年以上经验";
const link = (path: string) => ({ title: "数据分析师", url: `${SITE}${path}` });
const page = (path: string, rawText = TEXT): JobPage => ({ sourceUrl: `${SITE}${path}`, title: "数据分析师", company: "青橙数科", location: "", rawText, required: [], preferred: [] });

function library() {
  const saved: Array<JdFormInput & { id: string }> = [];
  const waiting: JdFormInput[] = [];
  const pause = () => new Promise((resolve) => { setTimeout(resolve, 1); });
  return { saved, ports: {
    prepare: async (form: JdFormInput) => { await pause(); return { id: String(waiting.push(form) - 1), duplicate: findDuplicateJd(form, saved) } as any; },
    execute: async (id: string) => { await pause(); const jdId = `jd${saved.length}`; saved.push({ ...waiting[Number(id)]!, id: jdId }); return { jdId }; },
  } };
}

test("two links of a list that lead to one posting keep it once", async () => {
  const { saved, ports } = library();
  const results = await saveJobLinks([link("/a"), link("/b"), link("/c")], { ...ports, read: async () => page("/job/1001.html") });
  assert.deepEqual([saved.length, results.map(({ state }) => state).sort()], [1, ["known", "known", "saved"]]);
});

test("one text for two cities is kept for both, also when the first was kept another day", async () => {
  const { saved, ports } = library();
  const read = async (url: string) => page(new URL(url).pathname);
  await saveJobLinks([link("/job/1001.html")], { ...ports, read });
  await saveJobLinks([link("/job/2002.html"), link("/job/3003.html")], { ...ports, read });
  assert.deepEqual(saved.map(({ sourceUrl }) => sourceUrl).sort(), ["1001", "2002", "3003"].map((id) => `${SITE}/job/${id}.html`));
  const again = await saveJobLinks([link("/job/2002.html"), link("/job/3003.html")], { ...ports, read });
  assert.deepEqual([saved.length, again.map(({ state, jdId }) => [state, saved.find(({ id }) => id === jdId)?.sourceUrl]).sort()],
    [3, [["known", `${SITE}/job/2002.html`], ["known", `${SITE}/job/3003.html`]]], "and each is found as itself");
});

test("the text of another site is the same posting", async () => {
  const { saved, ports } = library();
  await saveJobLinks([link("/job/1001.html")], { ...ports, read: async () => page("/job/1001.html") });
  const [result] = await saveJobLinks([link("/x")], { ...ports, read: async () => ({ ...page("/x"), sourceUrl: "https://careers.example/p/77" }) });
  assert.deepEqual([saved.length, result?.state], [1, "known"]);
});
