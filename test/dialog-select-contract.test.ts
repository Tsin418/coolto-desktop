import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { matchingOptions } from "../src/desktop/renderer/src/components/dialog-select-types.js";

async function renderer(path: string): Promise<string> {
  return readFile(new URL(`../src/desktop/renderer/src/${path}`, import.meta.url), "utf8");
}

test("[C3] DialogSelect uses themed listbox with teleport and keyboard support", async () => {
  const source = await renderer("components/DialogSelect.vue");
  assert.match(source, /<Teleport to="body">/u);
  assert.match(source, /role="listbox"/u);
  assert.match(source, /dialog-select-menu/u);
  assert.match(source, /onTriggerKeydown/u);
  assert.match(source, /onListKeydown/u);
  assert.match(source, /ArrowDown/u);
  assert.match(source, /aria-expanded/u);
});

test("[C3] DialogSelect anchors menu to viewport and avoids scroll clipping", async () => {
  const source = await renderer("composables/use-anchored-popover-position.ts");
  assert.match(source, /position:\s*"fixed"/u);
  assert.match(source, /addEventListener\("scroll"/u);
});

test("[C3] DialogSelect styles are loaded globally", async () => {
  const base = await renderer("styles/base.css");
  assert.match(base, /dialog-select\.css/u);
});

test("typing narrows a long list, in any order and width, and leaves the way to add a new one", () => {
  const options = [
    { value: "a", label: "微光科技 · 后端开发工程师" }, { value: "b", label: "微光科技 · 产品经理" },
    { value: "c", label: "Northwind · Backend Engineer" }, { value: "new", label: "添加一条投递", always: true },
  ];
  const found = (typed: string) => matchingOptions(options, typed).map(({ value }) => value);
  assert.deepEqual(found(""), ["a", "b", "c", "new"]);
  assert.deepEqual(found("后端 微光"), ["a", "new"]);
  assert.deepEqual(found("ｎｏｒｔｈwind"), ["c", "new"]);
  assert.deepEqual(found("没有这家"), ["new"]);
});
