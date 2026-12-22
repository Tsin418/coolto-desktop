import assert from "node:assert/strict";
import test from "node:test";

import { keepFocus, type FocusNode, type FocusPage } from
  "../src/desktop/renderer/src/lib/modal-focus.js";

class Fake {
  isConnected = true;
  tabIndex = 0;
  children: Fake[] = [];
  received: string[] = [];
  autofocus = false;
  constructor(readonly name: string, private readonly page: { focused: Fake | null; focus(node: Fake): void }) {}
  contains(other: unknown): boolean { return other === this || this.children.some((child) => child.contains(other)); }
  focus(): void { this.page.focus(this); }
  getClientRects(): unknown[] { return this.isConnected ? [1] : []; }
  hasAttribute(): boolean { return false; }
  querySelector(): unknown { return this.children.find((child) => child.autofocus) ?? null; }
  querySelectorAll(): Fake[] { return this.children; }
  dispatchEvent(event: { key: string }): boolean { this.received.push(event.key); return true; }
}

function setup() {
  let onFocus: (node: FocusNode) => void = () => undefined;
  let onChange = (): void => undefined;
  const keys: { capture: boolean; listener: (event: any) => void }[] = [];
  const body = { body: true };
  const state = {
    focused: null as Fake | null,
    modals: [] as Fake[],
    focus(node: Fake) { state.focused = node; onFocus(node as FocusNode); },
  };
  const page: FocusPage = {
    body,
    active: () => state.focused?.isConnected ? state.focused : body,
    modals: () => state.modals as FocusNode[],
    onFocus: (listener) => { onFocus = listener; },
    onKeydown: (listener, capture) => { keys.push({ listener, capture }); },
    onChange: (listener) => { onChange = listener; },
    copyKey: (event) => ({ key: event.key }),
  };
  keepFocus(page);
  return {
    state,
    node: (name: string) => new Fake(name, state),
    open(modal: Fake) { state.modals.push(modal); onChange(); },
    close(modal: Fake) {
      state.modals = state.modals.filter((item) => item !== modal);
      for (const node of [modal, ...modal.children]) node.isConnected = false;
      onChange();
    },
    remove(node: Fake) { node.isConnected = false; onChange(); },
    press(key: string, shiftKey = false) {
      const event = {
        key, shiftKey, target: page.active(), defaultPrevented: false, stopped: false,
        preventDefault() { event.defaultPrevented = true; },
        stopImmediatePropagation() { event.stopped = true; },
      };
      for (const { listener } of [...keys].sort((a, b) => Number(b.capture) - Number(a.capture))) {
        if (!event.stopped) listener(event);
      }
      return event;
    },
  };
}

test("a dialog takes the focus and gives it back to the button that opened it", () => {
  const app = setup();
  const button = app.node("button");
  button.focus();
  const dialog = app.node("dialog");
  const cancel = app.node("cancel");
  cancel.autofocus = true;
  dialog.children = [app.node("ok"), cancel];
  app.open(dialog);
  assert.equal(app.state.focused, cancel);
  dialog.children[0]!.focus();
  app.close(dialog);
  assert.equal(app.state.focused, button);
});

test("a dialog opened from a menu gives the focus back to the button of the menu", () => {
  const app = setup();
  const trigger = app.node("trigger");
  const item = app.node("item");
  trigger.focus();
  item.focus();
  const dialog = app.node("dialog");
  app.open(dialog);
  app.remove(item);
  assert.equal(app.state.focused, dialog, "the open dialog keeps the focus");
  app.close(dialog);
  assert.equal(app.state.focused, trigger);
});

test("a dialog that chose its own field keeps that choice", () => {
  const app = setup();
  const dialog = app.node("dialog");
  const field = app.node("field");
  dialog.children = [app.node("close"), field];
  field.focus();
  app.open(dialog);
  assert.equal(app.state.focused, field);
});

test("Escape reaches the dialog after its button was disabled while saving", () => {
  // Seen after saving the AI provider: the first Escape did nothing.
  const app = setup();
  const dialog = app.node("dialog");
  const save = app.node("save");
  dialog.children = [save];
  app.open(dialog);
  save.focus();
  app.state.focused = null;
  const event = app.press("Escape");
  assert.equal(event.stopped, true, "the key is handled once");
  assert.deepEqual(dialog.received, ["Escape"]);
});

test("Tab stays inside the open dialog", () => {
  const app = setup();
  const dialog = app.node("dialog");
  const [first, last] = [app.node("first"), app.node("last")];
  dialog.children = [first, last];
  app.open(dialog);
  last.focus();
  assert.equal(app.press("Tab").defaultPrevented, true);
  assert.equal(app.state.focused, first);
  app.press("Tab", true);
  assert.equal(app.state.focused, last);
  first.focus();
  assert.equal(app.press("Tab").defaultPrevented, false);
});

test("keys outside a dialog are left alone", () => {
  const app = setup();
  assert.equal(app.press("Escape").defaultPrevented, false);
  assert.equal(app.press("Tab").defaultPrevented, false);
});
