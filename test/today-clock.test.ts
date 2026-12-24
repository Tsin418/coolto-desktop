import assert from "node:assert/strict";
import test from "node:test";

test("the today page writes a time the way the applications page does, in English too", async () => {
  // Renderer modules use bundler resolution; a non-literal specifier keeps them out of
  // the Node tsc program while tsx still loads the real code.
  const locale = "../src/desktop/renderer/src/i18n/locale.js";
  const today = "../src/desktop/renderer/src/today/today-text.js";
  const { initializeLocale, setLocale } = await import(locale);
  const { clockLabel } = await import(today);
  (globalThis as any).localStorage ??= { getItem: () => null, setItem: () => undefined };
  (globalThis as any).document ??= { documentElement: {} };
  initializeLocale();
  setLocale("en-US");
  assert.equal(clockLabel(new Date(2026, 11, 24, 19, 17).getTime()), "19:17");
});
