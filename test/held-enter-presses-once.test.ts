import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { ignoreHeldEnter } from "../src/desktop/renderer/src/app/held-enter.js";

function press(key: string, repeat: boolean, onButton: boolean): boolean {
  let listener: ((event: unknown) => void) | undefined;
  ignoreHeldEnter({ addEventListener: ((_type: string, run: typeof listener) => { listener = run; }) as never });
  let stopped = false;
  listener!({ key, repeat, target: { closest: () => onButton ? {} : null }, preventDefault: () => { stopped = true; } });
  return !stopped;
}

// Holding Enter on "Submitted" or "Disconnect" also pressed the confirmation that took its place.
test("a held Enter key presses a button only once", () => {
  assert.equal(press("Enter", false, true), true, "the first press counts");
  assert.equal(press("Enter", true, true), false);
  assert.equal(press("Enter", true, false), true, "new lines in a text field go on");
  assert.equal(press("ArrowDown", true, true), true);
});

test("the main window installs it", async () => {
  assert.match(await readFile("src/desktop/renderer/src/main.ts", "utf8"), /^ignoreHeldEnter\(document\);$/mu);
});
