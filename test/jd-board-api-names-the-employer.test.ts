import assert from "node:assert/strict";
import test from "node:test";

import { readJobPage } from "../src/jd/page/read-job-page.js";

// A board hands out one job without the name of the company. The address of its API then names it.

const read = (url: string, job: unknown) => readJobPage(url, {
  lookup: async () => [{ address: "93.184.216.34" }],
  fetch: async () => new Response(JSON.stringify(job), { status: 200, headers: { "content-type": "application/json" } }),
});

test("the board in the address of the Greenhouse API names the employer, as it does for Lever", async () => {
  const lever = await read("https://api.lever.co/v0/postings/tallow/abc-1", { id: "abc-1", text: "SRE", hostedUrl: "https://jobs.lever.co/tallow/abc-1",
    categories: { location: "Toronto" }, lists: [{ text: "Requirements", content: "<li>Go</li>" }] });
  assert.equal(lever.company, "tallow");
  const greenhouse = await read("https://boards-api.greenhouse.io/v1/boards/tallow/jobs/1", { id: 1, title: "SRE", location: { name: "Toronto" },
    absolute_url: "https://boards.greenhouse.io/tallow/jobs/1", content: "&lt;h3&gt;Requirements&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;Go&lt;/li&gt;&lt;/ul&gt;" });
  assert.deepEqual([greenhouse.title, greenhouse.company, greenhouse.rawText.split("\n")[1]], ["SRE", "tallow", "tallow"]);
});
