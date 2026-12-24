import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Layout needs a real window; these keep the rules that were checked there from being lost.
const css = async (path: string) => (await readFile(new URL(`../src/desktop/renderer/src/${path}`, import.meta.url), "utf8")).replace(/\r\n/g, "\n");

test("the applications tools move down instead of out of a narrow window", async () => {
  const rule = /\.tracker-view-toolbar \{[^}]*\}/.exec(await css("styles/tracker-views.css"))?.[0] ?? "";
  assert.match(rule, /flex-wrap: wrap;/);
});

test("in English the two search fields take the first row, so no button falls to a row of its own", async () => {
  const search = await css("find-jobs/job-search.css");
  assert.match(search, /\.job-search-top \{ container-type: inline-size; \}/);
  assert.match(search, /@container[^{]*\{\s*:root:lang\(en\) \.job-search-field\.keyword \{ flex-basis: 55%;/);
});

test("the minimum pay is not written under the arrow of its list", async () => {
  const search = await css("find-jobs/job-search.css");
  // The class of a select sits on its button, so a rule for the box around it has to look inside.
  assert.match(search, /\.dialog-select:has\(> \.job-search-pay\) \{ width: 182px;/);
  assert.match(search, /\.job-search-tools \.dialog-select-trigger \{[^}]*padding: 0 30px 0 9px;/);
});
