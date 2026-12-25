import assert from "node:assert/strict";
import test from "node:test";

import { buildSetCheckedScript } from "../src/desktop/main/browser/browser-check-script.js";
import { buildFillScript } from "../src/desktop/main/browser/browser-fill-script.js";
import { buildClickScript } from "../src/desktop/main/browser/browser-writer-actions.js";
import { buildListTriggerScript, buildOpenListScript } from "../src/desktop/main/browser/browser-list-scripts.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

type Result = { ok: boolean; reason?: string; valueBefore?: string; valueAfter?: string; problem?: string };
const run = async (page: ReturnType<typeof miniPage>, script: string) => {
  const result = await page.run<Promise<Result>>(script);
  return JSON.parse(JSON.stringify(result)) as Result;
};
const input = (attrs: Record<string, string>, on: MiniNode["on"] = {}, more: Partial<MiniNode> = {}): MiniNode =>
  ({ tag: "input", attrs: { "data-fill-id": "f", ...attrs }, on, ...more });

test("a checkbox is answered with a click, the only event a React form listens to", async () => {
  let state = false;
  const page = miniPage(input({ type: "checkbox" }, { click: (_event, el) => { state = el.checked === true; } }));
  assert.equal((await run(page, buildSetCheckedScript("f", true))).ok, true);
  assert.equal(state, true);
  await run(page, buildSetCheckedScript("f", true));
  assert.equal(state, true, "a second call does not clear it again");
  assert.equal((await run(page, buildSetCheckedScript("f", false))).valueAfter, "未选中");
  assert.equal(state, false);
});

test("a checkbox the page sets back is reported and not claimed", async () => {
  const page = miniPage(input({ type: "checkbox" }, { click: (event) => event.preventDefault() }));
  assert.deepEqual(await run(page, buildSetCheckedScript("f", true)), { ok: false, reason: "not_kept" });
});

test("a radio made of plain elements is chosen, and never cleared by a click", async () => {
  const page = miniPage({ tag: "div", attrs: { role: "radio", "aria-checked": "false", "data-fill-id": "f" },
    on: { click: (_event, el) => el.setAttribute("aria-checked", "true") }, children: ["Yes"] });
  assert.equal((await run(page, buildSetCheckedScript("f", true))).ok, true);
  assert.equal((await run(page, buildSetCheckedScript("f", false))).reason, "radio_cannot_be_cleared");
});

test("the value the page kept is read back, with the message of the page", async () => {
  const page = miniPage({ tag: "div", children: [
    { tag: "label", attrs: { for: "phone" }, children: ["Phone"] },
    input({ id: "phone", "aria-invalid": "true", "aria-describedby": "e" }, { input: (_event, el) => { el.value = el.value!.slice(0, 7); } }),
    { tag: "p", attrs: { id: "e", role: "alert" }, children: ["Enter 11 digits"] },
  ] });
  const result = await run(page, buildFillScript("f", "13800001234"));
  assert.equal(result.valueAfter, "1380000");
  assert.equal(result.problem, "Enter 11 digits");
});

test("text is not forced into a field that only opens a list", async () => {
  assert.equal((await run(miniPage(input({ readonly: "" })), buildFillScript("f", "x"))).reason, "opens_a_list");
  assert.equal((await run(miniPage(input({ type: "password" })), buildFillScript("f", "x"))).reason, "password_forbidden");
});

test("the field hears focus and blur, so its own checks run", async () => {
  const heard: string[] = [];
  const note = (event: { type: string }) => { heard.push(event.type); };
  await run(miniPage(input({}, { focus: note, input: note, change: note, blur: note })), buildFillScript("f", "x"));
  assert.deepEqual([...new Set(heard)], ["focus", "input", "change", "blur"]);
});

test("a click opens a list that listens to mousedown and reaches the innermost element", async () => {
  const heard: string[] = [];
  const page = miniPage({ tag: "div", attrs: { "data-fill-id": "f" }, children: [
    { tag: "span", on: { mousedown: () => heard.push("down"), click: () => heard.push("click") }, children: ["添加"] } ] });
  await run(page, buildClickScript("f", "click"));
  assert.deepEqual(heard, ["down", "click"]);
});

test("a list drawn from plain elements is logged under the question beside it", async () => {
  const page = miniPage({ tag: "div", children: [{ tag: "div", children: ["所在城市"] },
    { tag: "div", children: [{ tag: "div", attrs: { "data-fill-id": "f", tabindex: "0" }, style: { cursor: "pointer" }, children: ["请选择城市"] }] }] });
  const trigger = await run(page, buildListTriggerScript("f")) as unknown as { id: string };
  assert.equal((await run(page, buildOpenListScript("f", trigger.id)) as { label?: string }).label, "所在城市");
});

test("words for a chat stay a draft: leaving its field could send them", async () => {
  for (const [placeholder, leaves] of [["请输入消息，按回车发送", false], ["Type your message", false], ["请输入自我介绍", true]] as Array<[string, boolean]>) {
    const heard: string[] = [];
    const note = (event: { type: string }) => { heard.push(event.type); };
    const result = await run(miniPage(input({ placeholder }, { input: note, change: note, blur: note })), buildFillScript("f", "您好"));
    assert.equal(result.valueAfter, "您好");
    assert.equal(heard.includes("change") || heard.includes("blur"), leaves, placeholder);
  }
});
