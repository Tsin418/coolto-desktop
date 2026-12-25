import assert from "node:assert/strict";
import test from "node:test";

import { readPageSnapshot } from "../src/desktop/main/browser/browser-content-reader.js";
import { readPageLinks } from "../src/desktop/main/browser/browser-page-links.js";

function page(answer: unknown) {
  const gestures: unknown[] = [];
  const contents = { executeJavaScript: async (_script: string, gesture: unknown) => { gestures.push(gesture); return answer; } };
  return { gestures, contents: contents as never };
}

// With a gesture the page may open a file dialog or ask for a device, as if the user had clicked in it.
test("looking at a page is no click of the user", async () => {
  const { gestures, contents } = page({});
  await readPageSnapshot(contents);
  await readPageLinks(contents);
  assert.deepEqual(gestures, [false, false]);
});

test("the background page is read beside its own scripts, in its frames as well", async () => {
  const runs: unknown[] = [];
  const answers = [[{ url: "https://a.io/", title: "a", text: "main" }, { text: "frame" }], [[{ href: "https://a.io/1", text: "one" }], [{ href: "https://a.io/2", text: "two" }]]];
  const contents = {
    mainFrame: { executeJavaScript: () => { throw new Error("the world of the page"); } },
    executeJavaScriptInIsolatedWorld: async (world: number, [{ code }]: [{ code: string }], gesture: boolean) => {
      runs.push([world > 1_000, gesture]);
      new Function(`return ${code}`);
      return answers.shift();
    },
  } as never;
  const snapshot = await readPageSnapshot(contents, { isolated: true });
  assert.deepEqual([snapshot.title, snapshot.text], ["a", "main\nframe"]);
  assert.deepEqual((await readPageLinks(contents, { isolated: true })).map(({ text }) => text), ["one", "two"]);
  assert.deepEqual(runs, [[true, false], [true, false]]);
});

test("a page that answers for the reader itself cannot flood the app", async () => {
  const long = "招聘".repeat(400_000);
  const snapshot = await readPageSnapshot(page({
    url: long, title: long, metaDescription: long, ogTitle: long, ogDescription: long, text: long,
    headings: Array(50).fill(long), jobData: Array(50).fill(long), formFields: Array(500).fill({}),
  }).contents);
  assert.ok(JSON.stringify(snapshot).length < 100_000);
  assert.equal(snapshot.headings?.length, 10);
});
