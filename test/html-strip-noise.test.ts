import assert from "node:assert/strict";
import test from "node:test";

import { fetchPublicHttpsPage, PUBLIC_HTTPS_MAX_BYTES, PUBLIC_HTTPS_MAX_DOWNLOAD_BYTES } from "../src/net/fetch-public-https-text.js";
import { readHtmlPage } from "../src/net/html-page.js";
import { stripHtmlNoise } from "../src/net/html-strip-noise.js";
import { readJobPage } from "../src/jd/page/read-job-page.js";

// Most of a recruiting page is scripts. They are taken out before the page is parsed, so the page can be
// ten times larger than what the parser is given, and a page built to stall the app still cannot.

const answer = (body: string) => ({
  lookup: async () => [{ address: "93.184.216.34" }],
  fetch: async () => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }),
});
const LINK = "https://careers.fieldmoss.io/jobs/welder";
const JOB = `<title>Welder - Kessler Tools</title><h1>Welder</h1><h2>Requirements</h2><ul><li>MIG welding</li><li>3 years of experience</li></ul>`;

test("a page is read the same with and without what nobody sees", () => {
  const seen = `<title>A &amp; B</title><script type="application/ld+json">{"@type":"JobPosting","title":"x"}</script><p>one<b>two</b></p>`;
  const noisy = `<title>A &amp; B</title><!-- <p>no</p> --><style>p{}</style><script type="application/ld+json">{"@type":"JobPosting","title":"x"}</script>`
    + `<p>one<svg viewBox="0 0 1 1"><title>icon</title><path d="M0"/></svg><b>two</b></p><script>var a = "<p>hidden</p>";</script>`
    + `<template><p>later</p></template><noscript>please</noscript><img src="data:image/png;base64,${"A".repeat(500)}">`;
  const stripped = stripHtmlNoise(noisy);
  assert.ok(stripped.length < 260, stripped);
  const [before, after] = [readHtmlPage(noisy), readHtmlPage(stripped)];
  assert.deepEqual(after, before);
  assert.deepEqual(after.jsonLd, readHtmlPage(seen).jsonLd);
  assert.equal(after.hasScript, true, "a page that needs a browser is still told apart");
});

test("text is not taken for noise", () => {
  for (const html of ["<p>a <!-- never closed", "<script>never closed <p>x</p>", "<p>5 < 7 <svgs>x</svgs></p>", "<title><!-- in a title --></title><p>x</p>",
    "<p title=\"data:short\">x</p>", "<a href='data:text/plain,abc'>x</a>"]) assert.equal(stripHtmlNoise(html), html);
  assert.equal(stripHtmlNoise("<textarea><!-- </textarea><p>kept</p><!-- c -->"), "<textarea></textarea><p>kept</p>");
});

test("a job page of two megabytes, nearly all of it scripts, is read", async () => {
  const page = await readJobPage(LINK, answer(`${JOB}<script>${"var x=1;".repeat(250_000)}</script>`));
  assert.deepEqual([page.title, page.required], ["Welder", ["MIG welding", "3 years of experience"]]);
});

test("the parser is never given more than its limit, and the download ends at its own", async () => {
  const long = await fetchPublicHttpsPage(LINK, answer(`${JOB}${"<p>x</p>".repeat(PUBLIC_HTTPS_MAX_BYTES / 8)}`));
  assert.deepEqual([long.cut, long.body.length], [true, PUBLIC_HTTPS_MAX_BYTES]);
  const endless = await fetchPublicHttpsPage(LINK, answer(`${JOB}<script>${"x".repeat(PUBLIC_HTTPS_MAX_DOWNLOAD_BYTES)}</script>`));
  assert.equal(endless.cut, true);
  assert.ok(endless.body.length <= PUBLIC_HTTPS_MAX_BYTES);
});

test("a long list of jobs that had to be cut is still a list", async () => {
  const jobs = Array.from({ length: 5_000 }, (_, id) => `<li><a href="/jobs/${id}">Lab Technician</a><p>Kessler Tools, Leipzig</p></li>`).join("");
  const page = await readJobPage("https://careers.fieldmoss.io/jobs", answer(`<title>Jobs</title><ul>${jobs}</ul>`));
  assert.equal(page.jobs?.length, 100);
  assert.match(page.notice ?? "", /只列出前面的一部分/u);
});

test("a hostile page of the largest size does not hold up the app", () => {
  for (const unit of ["<", "<script", "<script ", "<script>", "<script></script", "<svg \"", "<!--", "<!---", "<style></style>", "\"data:", "'data:\"", "<title>", "</script>",
    "<textarea><!--", "<script \">"]) {
    const page = unit.repeat(Math.ceil(PUBLIC_HTTPS_MAX_DOWNLOAD_BYTES / unit.length));
    const started = performance.now();
    stripHtmlNoise(page);
    const took = performance.now() - started;
    assert.ok(took < 2_500, `${unit}: ${took.toFixed(0)} ms`);
  }
});
