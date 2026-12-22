import assert from "node:assert/strict";
import test from "node:test";

import { fakePage, type FakeNode, loadComponent, mountSfc, registerSfc, settle } from
  "./support/tracker-sfc.js";

registerSfc(["UserAccountMenu"]);

test("Escape closes the account menu and gives focus back to its button", async (t) => {
  let root!: FakeNode;
  const page = fakePage(() => root);
  (globalThis as any).window = page.window;
  const { defineComponent, h, ref } = await import("vue");
  const Menu = await loadComponent("UserAccountMenu");
  const open = ref(false);
  const view = mountSfc(defineComponent({
    setup: () => () => h(Menu, {
      user: { email: "local@desktop" }, dark: false, open: open.value,
      updateState: { phase: "idle", currentVersion: "1.0.0" },
      updateChecking: false, updateUpToDate: false,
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
