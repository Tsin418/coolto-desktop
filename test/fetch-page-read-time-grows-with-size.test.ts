import assert from "node:assert/strict";
import test from "node:test";

import { PUBLIC_HTTPS_MAX_BYTES } from "../src/net/fetch-public-https-text.js";
import { readHtmlPage } from "../src/net/html-page.js";

/** Headings that are opened one inside the other and closed all at the end; every one holds a line of text. */
function nested(bytes: number): string {
  const count = Math.floor(bytes / "<h1><p>y</h1>".length);
  return "<h1><p>y".repeat(count) + "</h1>".repeat(count);
}

/** The best of three: one run can be held up by whatever else the machine is doing. */
function millisecondsToRead(html: string): number {
  return Math.min(...[1, 2, 3].map(() => {
    const started = performance.now();
    readHtmlPage(html);
    return performance.now() - started;
  }));
}

test("a page of the size the fetcher lets through is read in time that grows with its size, not its square", () => {
  readHtmlPage(nested(10_000)); // warm up
  const quarter = millisecondsToRead(nested(PUBLIC_HTTPS_MAX_BYTES / 4));
  const whole = millisecondsToRead(nested(PUBLIC_HTTPS_MAX_BYTES));
  assert.ok(whole < 2_500, `a 200 KB page took ${Math.round(whole)} ms on the main process`);
  assert.ok(whole < quarter * 8, `four times the page took ${(whole / quarter).toFixed(1)} times as long`);
});
