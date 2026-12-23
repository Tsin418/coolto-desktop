import assert from "node:assert/strict";
import test from "node:test";

import { readJobPage } from "../src/jd/page/read-job-page.js";

// A sentence of an open posting may speak of something "not available" or of a position being filled.
// Only the notice of the page says that the job is closed.

const LINK = "https://careers.fieldmoss.io/jobs/data-engineer";
const read = (sentence: string) => readJobPage(LINK, {
  lookup: async () => [{ address: "93.184.216.34" }],
  fetch: async () => new Response(`<title>Data Engineer - Acme</title><h1>Data Engineer</h1><p>Acme builds tools.</p><p>${sentence}</p>
    <h2>Requirements</h2><ul><li>SQL</li><li>Python</li></ul>`, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }),
});

test("a sentence of an open posting is not the notice that the job is closed", async () => {
  for (const sentence of [
    "This position is not available for visa sponsorship",
    "Please note this role is not available to candidates outside the UK",
    "If the position is filled before the closing date, the advert will be withdrawn",
    "该岗位不存在出差",
  ]) assert.equal((await read(sentence)).notice, undefined, sentence);
  assert.match((await read("This job is no longer available")).notice ?? "", /已关闭或下线/u);
});
