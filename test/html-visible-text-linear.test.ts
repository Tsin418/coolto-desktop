import assert from "node:assert/strict";
import test from "node:test";

import { fetchPublicHttpsText, PUBLIC_HTTPS_MAX_BYTES } from "../src/net/fetch-public-https-text.js";
import { decodeHtmlEntities, htmlToVisibleText } from "../src/net/html-visible-text.js";

// Page text is parsed in the Electron main process. Tag patterns that rescan the rest of
// the page from every unclosed "<" froze every IPC handler for ~10 s on a 200 KB page.
const BOUND_MS = 500;
const SIZE = PUBLIC_HTTPS_MAX_BYTES - 64;

function fill(unit: string): string {
  return unit.repeat(Math.ceil(SIZE / unit.length)).slice(0, SIZE);
}

function timed<T>(run: () => T): { value: T; ms: number } {
  const started = performance.now();
  const value = run();
  return { value, ms: Math.round(performance.now() - started) };
}

/** The previous regex implementation, kept as the reference for unchanged output. */
function referenceVisibleText(html: string, maxChars = 50_000): string {
  const text = decodeHtmlEntities(html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/giu, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/giu, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/giu, " ")
    .replace(/<[^>]+>/gu, " "))
    .replace(/\s+/gu, " ")
    .trim();
  return text.length <= maxChars ? text : Array.from(text).slice(0, maxChars).join("");
}

function referenceTitle(html: string, hostname: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/iu);
  const title = match?.[1] ? referenceVisibleText(match[1], 160) : "";
  return title || hostname;
}

async function fetchPage(body: string) {
  return fetchPublicHttpsText("https://jobs.example.com/jd", {
    lookup: async () => [{ address: "93.184.216.34" }],
    fetch: async () => new Response(body, { status: 200, headers: { "content-type": "text/html" } }),
  });
}

const HOSTILE_BODIES: Record<string, string> = {
  "unclosed <": fill("<"),
  "unclosed <script>": fill("<script>"),
  "<script without >": fill("<script "),
  "unclosed <style>": fill("<style>"),
  "unclosed <noscript>": fill("<noscript>"),
  "<a <b <c": fill("<a "),
};

for (const [name, body] of Object.entries(HOSTILE_BODIES)) {
  test(`visible text of a 200 KB page of ${name} takes linear time`, () => {
    const { value, ms } = timed(() => htmlToVisibleText(body));
    assert.ok(ms < BOUND_MS, `main thread blocked for ${ms} ms`);
    assert.equal(typeof value, "string");
  });
}

for (const unit of ["<title>", "<title ", "<TITLE>x"]) {
  test(`page title lookup on a 200 KB page of ${JSON.stringify(unit)} takes linear time`, async () => {
    const body = `<p>Readable job description</p>${fill(unit)}`;
    const started = performance.now();
    const page = await fetchPage(body);
    const ms = Math.round(performance.now() - started);
    assert.ok(ms < BOUND_MS, `main thread blocked for ${ms} ms`);
    assert.equal(page.title, "jobs.example.com");
  });
}

const NORMAL_PAGES = [
  "<html><head><title>Role</title><script>steal()</script></head><body><p>Build APIs</p></body></html>",
  "<p>A&#160;B &bull;</p>",
  "<div class=\"x\"><style type=\"text/css\">p{color:red}</style>Lead <b>payments</b> &amp; billing</div>",
  "<noscript><img src=x></noscript><SCRIPT type=module>let a = 1 < 2;</SCRIPT><span>Shanghai</span>",
  "<script>one</script>keep<script src=a.js></script>also<scripts>x</scripts>",
  "<img alt=\"a<b\">after <> raw < text > here <!-- comment --> end",
  "<ul>\n  <li>Go</li>\n  <li>Rust</li>\n</ul><Title>T</Title>",
];

test("normal HTML gives the same visible text as before", () => {
  for (const html of NORMAL_PAGES) {
    assert.equal(htmlToVisibleText(html), referenceVisibleText(html), html);
    assert.equal(htmlToVisibleText(html, 5), referenceVisibleText(html, 5), html);
  }
});

const PIECES = ["<", ">", "/", " ", "a", "x", "\n", "&amp;", "&lt;", "script", "SCRIPT", "style", "noscript",
  "title", "Title", "<script>", "</script>", "<style>", "</style>", "<noscript>", "</noscript>", "<title>",
  "</title>", "<scripts", "<p>", "</p>", "\"", "ſ"];

function randomHtml(next: () => number): string {
  let html = "";
  const count = 1 + Math.floor(next() * 14);
  for (let index = 0; index < count; index += 1) html += PIECES[Math.floor(next() * PIECES.length)];
  return html;
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

test("random tag soup gives the same visible text and title as the previous regexes", async () => {
  const next = seeded(20261217);
  for (let round = 0; round < 3_000; round += 1) {
    const html = randomHtml(next);
    assert.equal(htmlToVisibleText(html), referenceVisibleText(html), JSON.stringify(html));
  }
  for (let round = 0; round < 600; round += 1) {
    const body = `<p>Readable job description</p>${randomHtml(next)}`;
    assert.equal((await fetchPage(body)).title, referenceTitle(body, "jobs.example.com"), JSON.stringify(body));
  }
});
