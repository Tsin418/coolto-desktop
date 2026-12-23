import assert from "node:assert/strict";
import test from "node:test";

import { readJobPage } from "../src/jd/page/read-job-page.js";
import { PUBLIC_HTTPS_MAX_BYTES } from "../src/net/fetch-public-https-text.js";

// A page larger than the limit is still a job when its structured data was read to its end,
// whether or not the page also shows the posting.

const LINK = "https://careers.fieldmoss.io/jobs/welder";
const read = (body: string) => readJobPage(LINK, {
  lookup: async () => [{ address: "93.184.216.34" }],
  fetch: async () => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }),
});
const list = (...items: string[]) => `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
const asks = `<h2>Requirements</h2>${list("MIG welding", "3 years of experience")}`;
const posting = `<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", title: "Welder",
  hiringOrganization: { name: "Kessler Tools" }, description: asks })}</script>`;
const scripts = `<script>${"var x=1;".repeat(PUBLIC_HTTPS_MAX_BYTES / 6)}</script>`;

test("a large page whose structured data was read to its end is a job", async () => {
  // Control, as the change set intends it: the same structured data alone is enough.
  const hidden = await read(`<title>Welder - Kessler Tools</title>${posting}<div id="root"></div>${scripts}`);
  assert.deepEqual(hidden.required, ["MIG welding", "3 years of experience"]);
  // The same page, now also showing the posting above the scripts that make it large.
  const shown = await read(`<title>Welder - Kessler Tools</title>${posting}<h1>Welder</h1>${asks}${scripts}`);
  assert.deepEqual(shown.required, ["MIG welding", "3 years of experience"]);
});
