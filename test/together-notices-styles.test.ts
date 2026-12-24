import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Layout needs a real window; this keeps what was checked there from being lost.
const css = async (path: string) => (await readFile(new URL(`../src/desktop/renderer/src/${path}`, import.meta.url), "utf8")).replace(/\r\n/g, "\n");

test("a job just saved and a refused click stand above the waiting queue and the undo, not over their buttons", async () => {
  const stack = await css("styles/bottom-notices.css");
  assert.match(stack, /\.job-collected \{ bottom: calc\([^)]*\) \+ var\(--undo-bar\)\); \}/);
  assert.match(stack, /\.shell-notice \{ bottom: calc\([^;]*--queue-notices[^;]*--undo-bar[^;]*--job-notice[^;]*; \}/);
  // No other rule may put them back to one place.
  for (const [path, name] of [["styles/page-header.css", "shell-notice"], ["paste-job/paste-job.css", "job-collected"]] as const) {
    const rule = new RegExp(`\\.${name} \\{[^}]*\\}`).exec(await css(path))![0];
    assert.doesNotMatch(rule, /bottom:/, path);
  }
});
