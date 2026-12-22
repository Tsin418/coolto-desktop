import assert from "node:assert/strict";
import test from "node:test";

import type { MenuItemConstructorOptions } from "electron";

import { setHostLanguage } from "../src/desktop/main/host-language.js";
import { installMacAppMenu } from "../src/desktop/main/mac-app-menu.js";

const labels = (template: MenuItemConstructorOptions[] | undefined) =>
  (template?.[0]?.submenu as MenuItemConstructorOptions[]).flatMap(({ label }) => label ?? []);

test("the macOS menu names the product, in the language of the window", (t) => {
  t.after(() => setHostLanguage("zh-CN"));
  let shown: MenuItemConstructorOptions[] | undefined;
  installMacAppMenu((template) => { shown = template; }, "darwin");
  assert.equal(shown?.[0]?.label, "Coolto");
  assert.deepEqual(labels(shown), ["关于 Coolto", "隐藏 Coolto", "退出 Coolto"]);
  setHostLanguage("en-US");
  assert.deepEqual(labels(shown), ["About Coolto", "Hide Coolto", "Quit Coolto"]);
  // Copy, paste and undo work through this menu on macOS.
  assert.ok(shown?.some(({ role }) => role === "editMenu"));
});

test("other systems keep Electron's menu", () => {
  installMacAppMenu(() => assert.fail("no menu here"), "win32");
});
