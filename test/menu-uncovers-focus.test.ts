import assert from "node:assert/strict";
import test from "node:test";

// Non-literal specifiers keep renderer modules out of the Node type check.
const module = "../src/desktop/renderer/src/app/uncover-focus.js";

// Tab went from the open account menu to the conversations under it: the focus could not be seen.
test("a menu closes when the keyboard goes on to a control that the menu covers", async () => {
  const { uncoverFocus } = await import(module);
  const node = (...inside: object[]) => {
    const self = { closed: 0, parentElement: undefined as unknown, inside,
      contains: (other: unknown): boolean => other === self ||
        (inside as { contains(value: unknown): boolean }[]).some((child) => child.contains(other)),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), click: () => { self.closed += 1; } };
    return self;
  };
  const [trigger, entry, icon] = [node(), node(), node()];
  const menu = node(entry);
  const place = node(trigger, menu);
  trigger.parentElement = place;
  const row = node(icon);
  let onTop: unknown;
  const page = { elementFromPoint: () => onTop, querySelectorAll: () => [trigger] };

  onTop = icon;
  uncoverFocus(row, page);
  onTop = null;
  uncoverFocus(row, page);
  assert.equal(trigger.closed, 0, "the control is in view");
  onTop = menu;
  uncoverFocus(entry, page);
  assert.equal(trigger.closed, 0, "the focus is in the menu");
  onTop = node();
  uncoverFocus(row, page);
  assert.equal(trigger.closed, 0, "something else lies over it");
  onTop = entry;
  uncoverFocus(row, page);
  assert.equal(trigger.closed, 1);
});
