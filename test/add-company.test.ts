import assert from "node:assert/strict";
import test from "node:test";

import { addCompany } from "../src/desktop/renderer/src/job-assets/add-company.js";

const saved = {
  id: "jd-1", title: "后端开发工程师", company: null, location: "北京", sourceUrl: null, rawText: "正文", targetRole: null,
  requirements: [{ id: "r", text: "本科", importance: "high", v2Importance: "must_have" }],
};

test("adding a company changes nothing else of the job", async () => {
  const written: unknown[] = [];
  const api = {
    get: async () => ({ jds: [saved] }),
    prepareJdUpdate: async (input: unknown) => { written.push(input); return { id: "p" }; },
    executeJdProposal: async (id: string) => { written.push(id); return { jdId: "jd-1" }; },
  };
  await addCompany(api as never, "jd-1", "北辰科技");
  assert.deepEqual(written, [{ jdId: "jd-1", changes: { title: "后端开发工程师", company: "北辰科技", location: "北京",
    sourceUrl: null, rawText: "正文", required: ["本科"], preferred: [] } }, "p"]);
  await assert.rejects(addCompany(api as never, "gone", "x"), /已经不在/u);
});
