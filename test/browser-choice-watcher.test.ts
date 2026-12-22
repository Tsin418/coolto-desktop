import assert from "node:assert/strict";
import test from "node:test";

import { BrowserChoiceWatcher, type ChoiceField } from
  "../src/desktop/main/browser/browser-choice-watcher.js";

/** A form with two custom selects; menu entries belong to whichever field is open. */
function form() {
  const values: Record<string, string> = { edu: "请选择", city: "请选择省/市" };
  const labels: Record<string, string> = { edu: "最高学历 *", city: "期望城市 *" };
  const watcher = new BrowserChoiceWatcher(async (_contents, id, open): Promise<ChoiceField | null> => {
    if (id === "gone") return null;
    if (labels[id]) return { value: values[id]!, label: labels[id]!, isField: true };
    return { value: id, label: open ? "其他选项" : "", isField: false };
  });
  const click = (id: string, change?: () => void) =>
    watcher.around({} as never, "tab-1", id, async () => { change?.(); });
  return { values, click, watcher };
}

test("a value picked in a page's own menu is reported for review with the field's name", async () => {
  const { values, click } = form();
  assert.equal(await click("edu"), null, "opening the menu changes nothing");
  assert.deepEqual(await click("本科", () => { values.edu = "本科"; }), {
    fillId: "edu",
    meta: { elementType: "choice", label: "最高学历 *", valueBefore: "请选择", valueAfter: "本科" },
  });
});

test("a cascading select is reported once its last level changed the field", async () => {
  const { values, click } = form();
  await click("city");
  assert.equal(await click("广东省"), null);
  const picked = await click("深圳市", () => { values.city = "广东省 / 深圳市"; });
  assert.equal(picked?.meta.valueAfter, "广东省 / 深圳市");
  assert.equal(picked?.meta.valueBefore, "请选择省/市");
});

test("a component that updates late is still noticed, and an unrelated click is not a value", async () => {
  const { values, click } = form();
  await click("edu");
  const late = await click("硕士", () => { setTimeout(() => { values.edu = "硕士"; }, 100); });
  assert.equal(late?.meta.valueAfter, "硕士");
  const other = form();
  assert.equal(await other.click("查看更多"), null);
});

test("a menu in one tab never belongs to a field of another tab", async () => {
  const { values, click, watcher } = form();
  await click("edu");
  const other = await watcher.around({} as never, "tab-2", "本科", async () => { values.edu = "本科"; });
  assert.equal(other, null);
});
