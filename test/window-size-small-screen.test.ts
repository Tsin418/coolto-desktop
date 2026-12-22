import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { windowSizeFor } from "../src/desktop/main/window-size.js";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const wanted = { width: 1280, height: 820, minWidth: 940, minHeight: 640 };

// 1366 × 768 at 125% scaling, minus the taskbar. The message box was below the edge of the screen,
// and the minimum height did not allow the user to make the window smaller.
test("on a small laptop screen the whole window is visible", () => {
  assert.deepEqual(windowSizeFor(wanted, { width: 1093, height: 566 }),
    { width: 1093, height: 566, minWidth: 940, minHeight: 566 });
  assert.deepEqual(windowSizeFor(wanted, { width: 911, height: 472 }),
    { width: 911, height: 472, minWidth: 911, minHeight: 472 });
});

test("a large screen keeps the usual size", () => {
  assert.deepEqual(windowSizeFor(wanted, { width: 2560, height: 1400 }), wanted);
});

test("the main window and the browser window use it", () => {
  for (const path of ["desktop/main/index.ts", "desktop/main/browser/browser-window-factory.ts"]) {
    assert.match(read(path), /\.\.\.windowSizeFor\(\{[^}]+\}, screen\.getPrimaryDisplay\(\)\.workArea\)/u, path);
  }
});

// Side by side needed 1150 px: the right edge of the resume and the button for its versions
// were cut off, although the window itself can be 940 px wide.
test("at the minimum width the chat and an open panel fit next to the sidebar", () => {
  const css = (name: string) => read(`desktop/renderer/src/styles/${name}`);
  const narrow = css("base-resume-picker-dialog.css");
  const start = narrow.indexOf("@media (max-width: 1160px)");
  assert.ok(start >= 0);
  const block = narrow.slice(start, narrow.indexOf("@media (max-width: 820px)"));
  const minimum = (selector: string) => {
    const rule = [...block.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].find(([, names]) =>
      names!.trim().split(/,\s*\n\s*/u).some((name) => selector.startsWith(">") ? name.endsWith(selector) : name === selector));
    return Number(/min-width: (\d+)(?:px)?;/u.exec(rule?.[2] ?? "")?.[1] ?? NaN);
  };
  const sidebar = Number(/\.sidebar \{[^}]*min-width: (\d+)px/u.exec(css("base-sidebar-conversations.css"))![1]);
  assert.ok(sidebar + minimum("> .chat-pane") + 380 <= 940);
  // The reasons why a short resume is below standard squeezed its title into one letter per line.
  assert.match(block, /\.artifact-title-wrap \{[^}]*flex-wrap: wrap;/u);
  assert.match(block, /\.artifact-local-state \{[^}]*white-space: normal;/u);
  for (const panel of [".artifact-panel", ".jd-detail-panel", ".match-report-panel"]) assert.equal(minimum(panel), 0, panel);
});
