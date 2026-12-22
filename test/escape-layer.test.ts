import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { nextTick, ref } from "vue";

import { useEscapeLayer } from
  "../src/desktop/renderer/src/composables/use-escape-layer.js";
import { mountComposable } from "./support/renderer-mount.js";
import { fakePage, FakeNode } from "./support/tracker-sfc.js";

function setup(t: TestContext, names: string[], dialogs: string[] = []) {
  const root = new FakeNode("#root");
  const page = fakePage(() => root);
  (globalThis as any).window = page.window;
  const open = Object.fromEntries(names.map((name) => [name, ref(false)]));
  const closed: string[] = [];
  const mounted = mountComposable(() => {
    for (const name of names) {
      useEscapeLayer(() => open[name]!.value, () => {
        closed.push(name);
        open[name]!.value = false;
      }, { dialog: dialogs.includes(name) });
    }
  });
  t.after(() => mounted.unmount());
  return {
    closed, mounted, page,
    async show(name: string, dialog?: FakeNode) {
      if (dialog) root.children.push(dialog);
      open[name]!.value = true;
      await nextTick();
    },
    addDialog: (dialog: FakeNode) => { root.children.push(dialog); },
    removeDialog: () => { root.children.pop(); },
  };
}

function modal(...fields: FakeNode[]): FakeNode {
  const dialog = new FakeNode("section");
  dialog.props = { role: "dialog", "aria-modal": "true" };
  dialog.children = fields;
  return dialog;
}

test("Escape closes one layer at a time, the one opened last first", async (t) => {
  const { closed, page, show } = setup(t, ["menu", "panel"]);
  assert.equal(page.listeners.size, 0, "nothing listens while nothing is open");
  await show("panel");
  await show("menu");
  assert.equal(await page.escape(), true);
  assert.deepEqual(closed, ["menu"]);
  await page.escape();
  assert.deepEqual(closed, ["menu", "panel"]);
  assert.equal(await page.escape(), false, "an unused key is left to others");
  assert.equal(page.listeners.size, 0);
});

test("an Escape that belongs to someone else closes nothing", async (t) => {
  const { closed, page, show } = setup(t, ["panel"]);
  await show("panel");
  // Cancelling a pinyin candidate: Chromium on macOS, then engines that report 229.
  await page.escape({ isComposing: true });
  await page.escape({ keyCode: 229 });
  await page.escape({ defaultPrevented: true });
  await page.escape({ repeat: true });
  await page.escape({ key: "Enter" });
  assert.deepEqual(closed, []);
  await page.escape();
  assert.deepEqual(closed, ["panel"]);
});

test("a dialog from elsewhere keeps Escape away from the panel under it", async (t) => {
  const { addDialog, closed, page, removeDialog, show } = setup(t, ["panel"]);
  await show("panel");
  addDialog(modal());
  assert.equal(await page.escape(), false);
  assert.deepEqual(closed, []);
  removeDialog();
  await page.escape();
  assert.deepEqual(closed, ["panel"]);
});

test("a dialog closes while untouched and stays once it holds input", async (t) => {
  const { closed, page, show } = setup(t, ["panel", "editor"], ["editor"]);
  const text = new FakeNode("textarea");
  const choice = new FakeNode("button");
  choice.props.class = "dialog-select-trigger";
  choice.content = "General";
  await show("panel");
  await show("editor", modal(text, choice));

  page.touch();
  text.value = "Ask about on-call";
  await page.escape();
  text.value = "";
  choice.content = "Interview";
  await page.escape();
  assert.deepEqual(closed, [], "neither the typed note nor the picked type was thrown away");
  choice.content = "General";
  await page.escape();
  assert.deepEqual(closed, ["editor"]);
});

test("what a dialog loads by itself after opening is not input", async (t) => {
  const { closed, page, show } = setup(t, ["editor"], ["editor"]);
  const choice = new FakeNode("button");
  choice.props.class = "dialog-select-trigger";
  choice.content = "Choose a job";
  await show("editor", modal(choice));
  // The list of jobs arrives and shows the one the dialog was opened for.
  choice.content = "Backend engineer";
  await page.escape();
  assert.deepEqual(closed, ["editor"]);
});

test("a component that goes away takes its layer along", async (t) => {
  const { closed, mounted, page, show } = setup(t, ["panel"]);
  await show("panel");
  mounted.unmount();
  assert.equal(page.listeners.size, 0);
  assert.equal(await page.escape(), false);
  assert.deepEqual(closed, []);
});
