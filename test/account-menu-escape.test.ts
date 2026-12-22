import assert from "node:assert/strict";
import test from "node:test";

import { fakePage, type FakeNode, loadComponent, mountSfc, registerSfc, settle } from
  "./support/tracker-sfc.js";

registerSfc(["UserAccountMenu"]);
/** What the window offers; the menu reads the name of the profile from it. */
let fullName: string | null = null;
const listeners = new Set<(conversationId: string, event: { type: string }) => void>();
const bridge = {
  profile: { get: async () => ({ fullName }) },
  agent: { onEvent: (listener: (conversationId: string, event: { type: string }) => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  } },
};
const nameModule = "../src/desktop/renderer/src/profile/profile-name.js";

test("Escape closes the account menu and gives focus back to its button", async (t) => {
  let root!: FakeNode;
  const page = fakePage(() => root);
  (globalThis as any).window = Object.assign(page.window, { coolto: bridge });
  const { defineComponent, h, ref } = await import("vue");
  const Menu = await loadComponent("UserAccountMenu");
  const open = ref(false);
  const view = mountSfc(defineComponent({
    setup: () => () => h(Menu, {
      dark: false, open: open.value,
      updateState: { phase: "idle", currentVersion: "1.0.0" },
      onToggle: () => { open.value = !open.value; }, onClose: () => { open.value = false; },
    }),
  }));
  root = view.root;
  t.after(() => view.unmount());
  const button = root.byClass("user-menu-trigger")[0]!;

  assert.equal(await page.escape(), false, "a closed menu leaves the key alone");
  open.value = true;
  await settle();
  assert.equal(root.byClass("user-menu").length, 1);
  await page.escape({ isComposing: true });
  assert.equal(open.value, true);

  await page.escape();
  assert.equal(open.value, false);
  assert.equal(root.byClass("user-menu").length, 0);
  assert.equal(button.focused, 1);
});

test("the row at the bottom of the sidebar opens the profile and shows whose it is", async (t) => {
  let root!: FakeNode;
  const page = fakePage(() => root);
  (globalThis as any).window = Object.assign(page.window, { coolto: bridge });
  const { h } = await import("vue");
  const { loadProfileName, profileName } = await import(nameModule) as {
    loadProfileName(api: unknown): Promise<void>; profileName: { value: string };
  };
  const opened: unknown[] = [];
  const Menu = await loadComponent("UserAccountMenu");
  const view = mountSfc({ render: () => h(Menu, {
    dark: false, open: false, updateState: { phase: "idle", currentVersion: "1.0.0" },
    onOpenProfile: (trigger: unknown) => opened.push(trigger),
  }) });
  root = view.root;
  t.after(() => view.unmount());
  const row = root.byClass("user-identity")[0]!;
  assert.match(row.text, /填写姓名和联系方式/u, "an empty profile asks for what a resume needs");
  fullName = " 王小明 ";
  await loadProfileName(bridge);
  await settle();
  assert.match(row.text, /王小明/u);
  assert.doesNotMatch(row.text, /填写姓名/u);
  // Accepting a resume import in the chat saves the name too.
  fullName = "林小禾";
  for (const listener of listeners) listener("c-1", { type: "approval.completed" });
  await settle();
  assert.match(row.text, /林小禾/u);
  row.props.onClick();
  assert.equal(opened.length, 1);
  profileName.value = "";
  fullName = null;
});
