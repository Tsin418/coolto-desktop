import assert from "node:assert/strict";
import test from "node:test";

import { loadComponent, mountSfc, registerSfc, stub } from "./support/tracker-sfc.js";

registerSfc(["ResumeLineSpacingControl"]);

// The +/- buttons are disabled while a change is saved. The browser then drops the focus, and
// Escape, which the popover listens for, no longer reached it.
test("the focus returns to the popover after a change was saved", async () => {
  const body = {};
  const previous = (globalThis as any).document;
  const doc = { body, activeElement: body as unknown, addEventListener: () => undefined, removeEventListener: () => undefined };
  (globalThis as any).document = doc;
  try {
    const { h, reactive, nextTick } = await import("vue");
    const props = reactive({ value: 100, maximum: 120, saving: false });
    const control = await loadComponent("ResumeLineSpacingControl");
    const { root, unmount } = mountSfc({ render: () => h(control, { ...props }) });
    stub("IconButton").onClick();
    await nextTick();
    let focused = 0;
    root.byClass("resume-line-spacing-control")[0]!.props.onFocusin({ target: { focus: () => { focused += 1; } } });
    props.saving = true;
    await nextTick();
    props.saving = false;
    await nextTick();
    await nextTick();
    assert.equal(focused, 1);
    unmount();
  } finally {
    (globalThis as any).document = previous;
  }
});
