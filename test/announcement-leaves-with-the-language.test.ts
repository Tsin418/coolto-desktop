import assert from "node:assert/strict";
import test from "node:test";

// What was announced in one language is not left on the page after the switch to the other:
// the packaged check found "回答完成。" on every English page for eight seconds.
const { announce, announcement } = await import(
  new URL("../src/desktop/renderer/src/lib/announce.ts", import.meta.url).href
) as typeof import("../src/desktop/renderer/src/lib/announce.js");
const { setLocale } = await import(
  new URL("../src/desktop/renderer/src/i18n/locale.ts", import.meta.url).href
) as typeof import("../src/desktop/renderer/src/i18n/locale.js");
const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

test("an announcement goes when the language changes", async () => {
  setLocale("zh-CN");
  announce("回答完成。");
  await pause(90);
  assert.equal(announcement.value, "回答完成。");
  setLocale("en-US");
  assert.equal(announcement.value, "");
});

test("an announcement that was about to be made is not made in the old language", async () => {
  setLocale("zh-CN");
  announce("回答完成。");
  setLocale("en-US");
  await pause(90);
  assert.equal(announcement.value, "");
});

test("an announcement in the language in use stays to be read", async () => {
  setLocale("en-US");
  announce("The answer is ready.");
  await pause(90);
  setLocale("en-US");
  assert.equal(announcement.value, "The answer is ready.");
});
