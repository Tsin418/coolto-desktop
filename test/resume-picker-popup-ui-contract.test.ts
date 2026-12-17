import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function source(name: string): Promise<string> {
  return readFile(new URL(`../src/desktop/renderer/src/${name}`, import.meta.url), "utf8");
}

test("resume picker is a keyboard-dismissable dialog that takes and returns focus", async () => {
  const popup = await source("components/ResumePickerPopup.vue");
  // Reuses the shared dialog focus helper: Escape (IME-safe) closes, focus moves
  // into the popup on open and goes back to the opener when it unmounts.
  assert.match(popup, /import \{ useLoopDialogFocus \} from "\.\.\/agent-tasks\/use-loop-dialog-focus"/u);
  assert.match(popup, /useLoopDialogFocus\(\(\) => emit\("close"\)\)/u);
  const picker = popup.match(/<div[^>]*class="resume-picker"[^>]*>/u)?.[0] ?? "";
  assert.match(picker, /ref="dialog"/u, "the focus helper cannot find the popup");
  assert.match(picker, /role="dialog"/u);
  assert.match(picker, /aria-modal="true"/u);
  assert.match(picker, /aria-labelledby="resume-picker-title"/u);
  assert.match(picker, /@keydown="focus\.keydown"/u, "Escape does not reach the close handler");
  // The title exists while the library is loading and when it is empty.
  const title = popup.match(/<p[^>]*class="resume-picker-title"[^>]*>/u)?.[0] ?? "";
  assert.match(title, /id="resume-picker-title"/u);
  assert.match(title, /tabindex="-1"/u);
  assert.match(title, /data-loop-initial-focus/u, "focus never moves into the popup");
});

test("the shared focus helper closes on Escape and restores the opener", async () => {
  const helper = await source("agent-tasks/use-loop-dialog-focus.ts");
  assert.match(helper, /event\.key === "Escape"/u);
  assert.match(helper, /isImeComposing\(event\)/u);
  assert.match(helper, /previousFocus\?\.isConnected\) previousFocus\.focus\(\)/u);
  assert.match(helper, /querySelector<HTMLElement>\("\[data-loop-initial-focus\]"\)\?\.focus\(\)/u);
});
