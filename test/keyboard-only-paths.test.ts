import assert from "node:assert/strict";
import test from "node:test";

import {
  applicationRecord, fakePage, FakeNode, loadComponent, mountSfc, registerSfc, settle,
} from "./support/tracker-sfc.js";

// Found by going through the app without a mouse.
registerSfc(["DialogSelect", "ApplicationDetailPanel", "ExperienceEditor"]);

function page(): void {
  let root!: FakeNode;
  root = new FakeNode("body");
  (globalThis as any).window = { ...fakePage(() => root).window, coolto: {} };
  Object.assign((globalThis as any).document, {
    addEventListener: () => undefined, removeEventListener: () => undefined, getElementById: () => null,
  });
}
const press = (node: FakeNode, key: string) => {
  const event = {
    key, defaultPrevented: false, preventDefault() { event.defaultPrevented = true; },
    stopPropagation() { /* nothing above it here */ },
  };
  node.props.onKeydown(event);
  return event;
};

test("a list says which choice the arrow keys are on, and knows Home, End and Tab", async (t) => {
  page();
  const { defineComponent, h, ref } = await import("vue");
  const Select = await loadComponent("DialogSelect");
  const value = ref("a");
  const view = mountSfc(defineComponent({
    setup: () => () => h(Select, {
      modelValue: value.value, ariaLabel: "模型服务",
      options: ["a", "b", "c", "d"].map((id) => ({ value: id, label: id })),
      "onUpdate:modelValue": (next: string) => { value.value = next; },
    }),
  }));
  t.after(() => view.unmount());
  const trigger = view.root.byTag("button")[0]!;
  assert.equal(trigger.props.role, "combobox", "a plain button cannot name the active choice");
  assert.equal(trigger.props["aria-activedescendant"], undefined);
  const active = () => String(trigger.props["aria-activedescendant"]).split("-").at(-1);

  press(trigger, "Enter");
  await settle();
  assert.equal(active(), "0");
  press(trigger, "End");
  await settle();
  assert.equal(active(), "3");
  press(trigger, "Home");
  press(trigger, "ArrowDown");
  await settle();
  assert.equal(active(), "1");
  press(trigger, "Enter");
  await settle();
  assert.equal(value.value, "b");
  assert.equal(trigger.props["aria-expanded"], false);

  press(trigger, "ArrowDown");
  await settle();
  assert.equal(press(trigger, "Tab").defaultPrevented, false, "Tab goes on to the next field");
  await settle();
  assert.equal(trigger.props["aria-expanded"], false, "and leaves no open list behind");
  assert.equal(value.value, "b");
});

test("opening an application moves the keyboard into its panel", async (t) => {
  page();
  const { defineComponent, h, ref } = await import("vue");
  const Panel = await loadComponent("ApplicationDetailPanel");
  const application = ref(applicationRecord("app-a"));
  const view = mountSfc(defineComponent({
    setup: () => () => h(Panel, {
      application: application.value, references: { jds: [], resumes: [] },
      detail: { statusEvents: [], interviews: [], notes: [], reminders: [] }, submissionReceipt: undefined,
    }),
  }));
  t.after(() => view.unmount());
  await settle();
  const panel = view.root.byClass("tracker-detail-panel")[0]!;
  assert.equal(panel.focused, 1);
  application.value = { ...application.value, roleName: "FE" };
  await settle();
  assert.equal(panel.focused, 1, "a saved change leaves the focus where it is");
  application.value = applicationRecord("app-b");
  await settle();
  assert.equal(panel.focused, 2);
});

test("the panel closes when the keyboard goes on to a card that lies under it", async (t) => {
  page();
  let onFocus = (_event: object): void => assert.fail("nobody listens to the focus");
  const card = new FakeNode("button");
  let onTop: unknown = card;
  (globalThis as any).window.addEventListener = (type: string, listener: typeof onFocus) => {
    if (type === "focusin") onFocus = listener;
  };
  (globalThis as any).document.elementFromPoint = () => onTop;
  let closed = 0;
  const view = mountSfc(await loadComponent("ApplicationDetailPanel"), {
    application: applicationRecord("app-a"), references: { jds: [], resumes: [] },
    detail: { statusEvents: [], interviews: [], notes: [], reminders: [] }, submissionReceipt: undefined,
    onClose: () => { closed += 1; },
  });
  t.after(() => view.unmount());
  await settle();
  const panel = view.root.byClass("tracker-detail-panel")[0]!;
  onFocus({ target: card });
  assert.equal(closed, 0, "a card beside the panel");
  onFocus({ target: view.root.byClass("tracker-detail-tabs")[0]!.byTag("button")[0]! });
  assert.equal(closed, 0, "inside the panel");
  onTop = panel;
  onFocus({ target: card });
  assert.equal(closed, 1);
});

test("the experience editor starts in its title field", async (t) => {
  page();
  const Editor = await loadComponent("ExperienceEditor");
  const { emptyExperienceDraft } = await import(
    "../src/desktop/renderer/src/experiences/experience-form.js") as any;
  const view = mountSfc(Editor, { mode: "create", initial: emptyExperienceDraft() });
  t.after(() => view.unmount());
  await settle();
  const title = view.root.byTag("input").find((node) => node.props["data-field"] === "title")!;
  assert.equal(title.focused, 1);
});
