// A filled value was labelled "已写入" (Saved in English), as if the form had been saved or sent.
import assert from "node:assert/strict";
import test from "node:test";

import { setLocale } from "../src/desktop/renderer/src/i18n/locale.js";
import { loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["FillChecklist"]);

const state = async (locale: "zh-CN" | "en-US") => {
  setLocale(locale);
  const { root, unmount } = mountSfc(await loadComponent("FillChecklist"), {
    records: [{ fillId: "f", label: "姓名", writtenValue: "王小明", decision: "pending" }], left: [], reviewing: false,
    reveal: async () => true,
  });
  await settle();
  const text = root.byClass("fill-note").map((note) => note.text.trim()).join();
  unmount();
  return text;
};

test("a value nobody has checked says it is only filled into the page", async () => {
  assert.equal(await state("zh-CN"), "已填进网页，未核对");
  assert.equal(await state("en-US"), "Filled in, not checked");
  setLocale("zh-CN");
});
