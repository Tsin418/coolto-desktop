import assert from "node:assert/strict";
import test from "node:test";

import { nextTick, ref } from "vue";

// Non-literal specifiers keep renderer modules out of the Node type check.
const popoverModule = "../src/desktop/renderer/src/resume-workspace/use-resume-lock-popover.js";

function field(top: number) {
  const listeners = new Map<string, (event: any) => void>();
  const element = {
    classList: { contains: () => false, add: () => undefined },
    tabIndex: -1, title: "", innerText: "Staff Engineer", focused: 0,
    addEventListener: (type: string, listener: (event: any) => void) => { listeners.set(type, listener); },
    getBoundingClientRect: () => ({ left: 40, top, bottom: top + 10 }),
    closest: () => null,
    focus() { element.focused += 1; },
  };
  return { element, press: (key: string) => listeners.get("keydown")!({ key, preventDefault() { /* used */ } }) };
}

// Enter opened the explanation, but its buttons were some seventy Tab presses away, Escape did
// nothing, and the fields reached meanwhile were hidden behind it.
test("the explanation for content from the profile can be used with the keyboard", async () => {
  const { useResumeLockPopover } = await import(popoverModule);
  const page = { getBoundingClientRect: () => ({ left: 0, top: 100 }), clientWidth: 600, clientHeight: 600, scrollTop: 300 };
  const { locked, makeLocked, popover, close, leave } = useResumeLockPopover(
    ref(page) as any, () => ({ artifactId: "a" }) as any);
  const button = { focused: 0, focus() { button.focused += 1; } };
  popover.value = { querySelector: () => button, contains: (node: unknown) => node === button } as any;

  const high = field(200);
  makeLocked(high.element as any);
  high.press("Enter");
  await nextTick();
  assert.equal(button.focused, 1);
  assert.equal(locked.value?.top, 418, "below the field, also on a page that was scrolled");

  close();
  assert.equal(locked.value, undefined);
  assert.equal(high.element.focused, 1, "back where the user was");

  const low = field(660);
  makeLocked(low.element as any);
  low.press(" ");
  await nextTick();
  assert.ok(locked.value!.top - page.scrollTop + 150 <= page.clientHeight, "never cut off below");
  assert.ok(locked.value!.top - page.scrollTop + 150 <= 660 - 100, "nor over the field itself");

  leave({ relatedTarget: button } as any);
  assert.ok(locked.value, "from one of its buttons to the other");
  leave({ relatedTarget: null } as any);
  assert.equal(locked.value, undefined);
  assert.equal(low.element.focused, 0, "whoever leaves is not called back");
});
