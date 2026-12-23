import assert from "node:assert/strict";
import test from "node:test";

import { jobOn } from "../src/jd/page/read-job-page.js";
import { readHtmlPage } from "../src/net/html-page.js";
import { PUBLIC_HTTPS_MAX_BYTES } from "../src/net/fetch-public-https-text.js";

// Pages within the size limit that are built badly are still read without holding up the app.
// Each took about five seconds before. The bound leaves room for a slow machine that runs other tests too.

const url = new URL("https://a.example/job/1");
const took = (html: string) => {
  assert.ok(html.length <= PUBLIC_HTTPS_MAX_BYTES, `${html.length} bytes`);
  const started = performance.now();
  jobOn(readHtmlPage(html), url);
  return performance.now() - started;
};

test("structured data that is one unfinished string of escaped quotes is given up at once", () => {
  const time = took(`<script type="application/ld+json">{"a":"${"\\\"".repeat(95_000)}</script>`);
  assert.ok(time < 2_000, `${time.toFixed(0)} ms`);
});

test("many headings in the menu and many lines below them are read at once", () => {
  const time = took(`<nav>${"<h1>a</h1>".repeat(9_000)}</nav>${"<p>b</p>".repeat(12_000)}`);
  assert.ok(time < 2_000, `${time.toFixed(0)} ms`);
});
