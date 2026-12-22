import assert from "node:assert/strict";
import test from "node:test";

import { isUserOnlyField, type PageFieldDescriptor } from "../src/browser/user-only-field-policy.js";
import type { FormElementSummary } from "../src/browser/types.js";
import { normalizeSummary } from "../src/desktop/main/browser/browser-content-writer.js";
import { buildFieldDescriptorScript } from "../src/desktop/main/browser/browser-user-only-fields.js";
import { buildTagElementsScript } from "../src/desktop/main/browser/browser-writer-scripts.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

// Moka, Beisen and most component libraries: no <label>, no role, only text beside the control.
const item = (title: string, ...children: (MiniNode | string)[]): MiniNode => ({
  tag: "div", children: [{ tag: "div", children: [title] }, { tag: "div", children }],
});
const input = (attrs: Record<string, string> = {}, value = ""): MiniNode => ({ tag: "input", attrs, value });
const select = (text: string, ...menu: string[]): MiniNode => ({
  tag: "div", children: [
    { tag: "div", style: { cursor: "pointer" }, attrs: { tabindex: "0" }, children: [{ tag: "span", children: [text] }] },
    ...(menu.length ? [{ tag: "div", style: { position: "absolute" }, children: menu.map((entry) => (
      { tag: "div", style: { cursor: "pointer" }, children: [entry] })) } satisfies MiniNode] : []),
  ],
});
const tagged = (...nodes: MiniNode[]) => {
  const page = miniPage(...nodes);
  const list = page.run<(FormElementSummary & { fieldName?: string })[]>(buildTagElementsScript(200)).map(normalizeSummary);
  const refused = (text: string): boolean => {
    const target = list.find((entry) => entry.text === text || entry.label.startsWith(text));
    assert.ok(target, `${text} is not reachable: ${JSON.stringify(list)}`);
    const field = page.run<PageFieldDescriptor | null>(buildFieldDescriptorScript(target.fillId));
    return !!field && isUserOnlyField(field);
  };
  return { list, refused };
};

test("fields without a label element are named by the text beside them", () => {
  const { list } = tagged(item("姓名 *", input({ placeholder: "请输入" })), item("邮箱 *", input()),
    item("自我评价", { tag: "div", attrs: { contenteditable: "true" } }));
  assert.deepEqual(list.map((entry) => entry.label), ["姓名 *", "邮箱 *", "自我评价"]);
});

test("a radio button carries its answer and the question it belongs to", () => {
  const radio = (answer: string): MiniNode => ({
    tag: "span", children: [input({ type: "radio", name: "move", value: answer }), answer],
  });
  const { list } = tagged(item("是否接受调剂", radio("是"), radio("否")));
  assert.deepEqual(list.map((entry) => [entry.label, entry.text]),
    [["是", "是否接受调剂"], ["否", "是否接受调剂"]]);
});

test("a select made of plain elements and the entries of its menu can be clicked", () => {
  const { list } = tagged(item("姓名 *", input()), item("最高学历 *", select("请选择", "本科", "硕士")));
  assert.deepEqual(list.map((entry) => [entry.elementType, entry.label, entry.text]), [
    ["input", "姓名 *", undefined], ["other", "最高学历 *", "请选择"],
    ["other", "本科", "本科"], ["other", "硕士", "硕士"],
  ]);
});

test("cards and banners are not listed as form controls", () => {
  const { list } = tagged({ tag: "div", style: { cursor: "pointer" }, children: [
    { tag: "a", attrs: { href: "/job" }, children: ["后端开发工程师"] },
  ] }, { tag: "div", children: ["普通文字"] });
  assert.deepEqual(list.map((entry) => entry.elementType), ["a"]);
});

test("a home-made select for a personal question stays with the user, open or closed", () => {
  const form = () => tagged(item("姓名 *", input()), item("性别 *", select("请选择", "先生", "女士 / 其他")),
    item("最高学历 *", select("点击选择", "本科")));
  assert.equal(form().refused("请选择"), true);
  assert.equal(form().refused("女士 / 其他"), true);
  assert.equal(form().refused("本科"), false);
  assert.equal(form().refused("点击选择"), false);
});

test("what the user typed into a personal field is not handed to the model", () => {
  const { list } = tagged(item("姓名 *", input({}, "陈晓岚")), item("身份证号", input({}, "440300199001011234")),
    { tag: "div", children: [input({ name: "candidateGender" }, "女")] });
  assert.equal(list[0]!.currentValue, "陈晓岚");
  assert.equal(JSON.stringify(list).includes("440300"), false);
  assert.equal(list[2]!.currentValue, undefined);
  assert.equal("fieldName" in list[0]!, false);
});
