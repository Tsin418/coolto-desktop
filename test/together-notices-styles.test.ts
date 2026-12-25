import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Layout needs a real window; this keeps what was checked there from being lost.
const css = async (path: string) => (await readFile(new URL(`../src/desktop/renderer/src/${path}`, import.meta.url), "utf8")).replace(/\r\n/g, "\n");

test("the settings open above whatever dialog their shortcut was pressed in, and below their own menus", async () => {
  const level = async (path: string, rule: RegExp) => Number(rule.exec(await css(path))![1]);
  const settings = await level("styles/base-settings-dialog.css", /^body:has\(.*\) \.settings-dialog-backdrop \{\s*z-index: (\d+);/m);
  for (const [path, rule] of [
    ["styles/base-resume-picker-dialog.css", /^\.dialog-backdrop \{[^}]*z-index: (\d+);/m], ["styles/page-header.css", /\.apply-sheet-backdrop \{[^}]*z-index: (\d+);/],
    ["styles/ai-native-loops.css", /\.loop-dialog-backdrop \{ z-index: (\d+); \}/], ["styles/base-resume-picker-dialog.css", /^\.resume-picker-backdrop \{[^}]*z-index: (\d+);/m],
  ] as const) assert.ok(await level(path, rule) < settings, path);
  assert.ok(await level("composables/use-anchored-popover-position.ts", /zIndex: (\d+)/) > settings);
  assert.ok(await level("styles/base-foundations.css", /\.dialog-backdrop--topmost \{ z-index: (\d+); \}/) > settings);
});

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

test("no notice lies on the buttons of the apply panel or of the ticked search results", async () => {
  const stack = await css("styles/bottom-notices.css");
  // The hint about reminders waits; a refused click stands beside the panel, or above its foot in a narrow window.
  assert.match(stack, /body:has\(\.dialog-backdrop, \.apply-sheet, \.tracker-detail-panel\) \.reminder-hint \{ display: none; \}/);
  assert.match(stack, /body:has\(\.apply-sheet\) :is\(\.job-collected, \.shell-notice\) \{ left: calc\(\(100vw - 560px\) \/ 2\);/);
  assert.match(stack, /body:has\(\.apply-sheet\) \.shell-notice \{ bottom: calc\(var\(--sheet-foot\) \+ var\(--job-notice\)\); \}/);
  assert.match(stack, /\.job-search-picked\) \{ --undo-bar: 54px; \}/);
  assert.match(stack, /body:has\(\.apply-notices:not\(\.in-chat\)\) \.job-search-dock \{ bottom: calc\(var\(--queue-notices\)/);
});

test("the undo of a notice stands in the middle of its page, and beside open details, not under them", async () => {
  const bar = await css("mail/NoticeUndoBar.vue");
  assert.match(bar, /\.main-workspace:has\(> \.notice-undo\) \{ position: relative; \}/);
  const level = (text: string, rule: RegExp) => Number(rule.exec(text)![1]);
  const beside = /:has\(\.tracker-detail-panel\) > \.notice-undo:not\(\.in-chat\) \{ z-index: (\d+); margin-left: 20px; max-width: [^;]+470px\)\); \}/;
  assert.ok(level(bar, beside) > level(await css("styles/tracker-forms.css"), /^\.tracker-detail-panel \{[^}]*z-index: (\d+);/m));
});
