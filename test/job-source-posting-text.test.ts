import assert from "node:assert/strict";
import test from "node:test";

import { fetchGreenhouseJobs } from "../src/job-scout/greenhouse-job-source.js";
import { plainText } from "../src/job-scout/job-source-fetch.js";
import { fetchLeverJobs } from "../src/job-scout/lever-job-source.js";
import { decodeHtmlEntities } from "../src/net/html-entities.js";
import { htmlToVisibleText } from "../src/net/html-visible-text.js";

const response = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" },
});

async function greenhouseDescription(content: string): Promise<string> {
  const result = await fetchGreenhouseJobs("acme", "Acme", async () => response({ jobs: [{
    id: 1, title: "Engineer", content, absolute_url: "https://boards.greenhouse.io/acme/jobs/1",
  }] }));
  return result.listings[0]!.description;
}

test("Greenhouse posting text has no leftover HTML entities", async () => {
  assert.equal(
    await greenhouseDescription(
      "&lt;p&gt;We&amp;rsquo;re hiring &amp;mdash; salary &amp;euro;80k&amp;hellip; " +
      "it&amp;#8217;s &amp;#x2F; remote, S&amp;atilde;o Paulo &amp;bull; caf&amp;Eacute;&lt;/p&gt;",
    ),
    "We’re hiring — salary €80k… it’s / remote, São Paulo • cafÉ",
  );
});

test("posting text is unescaped exactly once", () => {
  assert.equal(plainText("<p>Use &amp;lt;div&amp;gt; tags</p>"), "Use &lt;div&gt; tags");
});

test("a pasted career page shows the same decoded punctuation", () => {
  assert.equal(htmlToVisibleText("<p>You&rsquo;ll own R&amp;D &ndash; 5&frac12; days</p>"),
    "You’ll own R&D – 5½ days");
  assert.equal(htmlToVisibleText("<p>AT&T &unknown; &constructor;</p>"), "AT&T &unknown; &constructor;");
});

// The HTML standard reads numeric references 128-159 as Windows-1252, not as control characters.
test("numeric references 128-159 decode as Windows-1252", () => {
  assert.equal(
    decodeHtmlEntities("We&#146;re hiring &#150; &#147;Go&#148; &#x95; &#128;80k&#133; &#153;&#x9F;"),
    "We’re hiring – “Go” • €80k… ™Ÿ",
  );
  const all = Array.from({ length: 32 }, (_, index) => decodeHtmlEntities(`&#${128 + index};`)).join("");
  assert.equal(all,
    "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ");
  assert.equal(decodeHtmlEntities("&#127;&#160;&#161;"), "\u007f ¡", "neighbours are unaffected");
});

for (const unit of ["<", "<script>", "<style ", "&lt;"]) {
  test(`a posting full of ${JSON.stringify(unit)} does not block the main process`, () => {
    const hostile = unit.repeat(Math.ceil(150_000 / unit.length));
    const started = performance.now();
    plainText(hostile);
    const elapsed = performance.now() - started;
    assert.ok(elapsed < 1_000, `took ${Math.round(elapsed)} ms`);
  });
}

// Lever Postings API: `descriptionPlain` holds only the opening and body. The requirement
// bullets are in `lists` and the closing text in `additional(Plain)`.
test("Lever posting text includes requirement lists, pay and closing text", async () => {
  const result = await fetchLeverJobs("acme", "Acme", async () => response([{
    id: "p-1", text: "Backend Engineer", hostedUrl: "https://jobs.lever.co/acme/p-1",
    descriptionPlain: "Join our platform team.\n",
    lists: [
      { text: "Requirements:", content: "<li>8+ years of Go</li><li>Mandarin &amp; Cantonese</li>" },
      { text: "Responsibilities", content: "<ul><li><b>On-call</b> rotation</li></ul>" },
      { text: "", content: "" },
      null,
    ],
    salaryDescriptionPlain: "HK$60k per month",
    additional: "<div>Onsite in Hong Kong 5 days a week.</div>",
    categories: { location: "Hong Kong" },
  }]));
  assert.equal(result.listings[0]!.description, [
    "Join our platform team.",
    "Requirements:\n- 8+ years of Go\n- Mandarin & Cantonese",
    "Responsibilities\n- On-call rotation",
    "HK$60k per month",
    "Onsite in Hong Kong 5 days a week.",
  ].join("\n\n"));
});

test("a Lever posting without lists keeps its plain description", async () => {
  const result = await fetchLeverJobs("acme", "Acme", async () => response([{
    id: "p-2", text: "Designer", hostedUrl: "https://jobs.lever.co/acme/p-2",
    description: "<div>Design &amp; ship</div>", lists: "unexpected",
  }]));
  assert.equal(result.listings[0]!.description, "Design & ship");
});
