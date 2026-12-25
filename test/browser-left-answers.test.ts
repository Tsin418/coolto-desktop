import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { closeWindows, fillWindow, SETTLED_MS } from "./support/fill-window.js";
import type { MiniElement, MiniNode } from "./support/mini-dom.js";

const { createBrowserFillFormTool } = await import("../src/tools/browser/browser-fill-form.js");
const { formBarView } = await import("../src/desktop/main/browser/browser-form-bar.js");
const { DRAWN_BUTTONS_SCRIPT } = await import("../src/desktop/main/browser/browser-drawn-buttons-script.js");
const { miniPage } = await import("./support/mini-dom.js");

// One click on "fill in this form", and answers that the assistant leaves to the user on the way.

afterEach(closeWindows);

const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => ({ tag, attrs, children });
const name = el("input", { "data-fill-id": "name", "aria-label": "姓名" });
const LOOK_MS = 1_100;

/** The assistant fills in these fields with one call, as the whole form is filled in. */
async function filled(page: MiniNode[], fields: object[]) {
  const h = fillWindow({ page: [name, ...page] });
  await h.start();
  const said = await createBrowserFillFormTool(h.operator).execute("call", { fields: [{ fillId: "name", value: "王大明" }, ...fields] } as never)
    .then(({ content }) => (content[0] as { text: string }).text);
  const at = (fillId: string): MiniElement => h.state.page.document.querySelector(`[data-fill-id="${fillId}"]`)!;
  return { ...h, said, at };
}

const radios = (question: string, ...answers: string[]): MiniNode => el("fieldset", {}, el("legend", {}, question),
  ...answers.map((text, i) => el("label", {}, el("input", { type: "radio", name: "q", "data-fill-id": `r${i}` }), text)));

test("a question the user decides stops nothing: the rest is filled, it is framed and named once, and any answer goes on", async () => {
  const h = await filled([radios("谁可以看到我的简历", "所有企业可见", "仅自己可见")], [{ fillId: "r0", checked: true }, { fillId: "r1", checked: true }]);
  assert.match(h.said, /填上 1\/3 项/u);
  assert.match(h.said, /r0：没填上。left_to_user：没有替用户回答「谁可以看到我的简历」.*用户选好以后，APP 会自动/u);
  assert.equal(h.at("name").value, "王大明");
  assert.deepEqual([h.at("r0").checked, h.at("r1").checked], [false, false]);
  h.chat.ended(false);
  await delay(20);
  const { notice, next, more } = h.forms.view()!;
  assert.deepEqual({ notice, text: next?.text, answers: next?.answers, more }, { notice: "press_by_hand", text: "谁可以看到我的简历", answers: true, more: 0 });
  // The other one than the assistant tried.
  h.at("r1").checked = true;
  h.pressOn(h.at("r1"));
  await delay(SETTLED_MS);
  assert.notEqual(h.forms.view()?.notice, "press_by_hand");
  const { intent, ticket } = h.handed[1]!;
  assert.deepEqual({ intent, asks: !ticket }, { intent: "pressed", asks: false });
});

test("with nothing left to check, the chat goes on by itself after the user's answer, with the same permission", async () => {
  const h = fillWindow({ page: [radios("谁可以看到我的简历", "所有企业可见", "仅自己可见")] });
  await h.start();
  await assert.rejects(h.operator.setChecked("r0", true), /left_to_user/u);
  h.chat.ended(false);
  await delay(20);
  const second = h.state.page.document.querySelector("[data-fill-id=\"r1\"]")!;
  second.checked = true;
  h.pressOn(second);
  await delay(SETTLED_MS);
  const { intent, button, ticket, show } = h.handed[1]!;
  assert.deepEqual({ intent, button, asks: !ticket, show }, { intent: "pressed", button: "谁可以看到我的简历", asks: false, show: false });
});

test("the field of a list is framed, not the entry that goes with the list, and is done once it shows an answer", async () => {
  const pressed: string[] = [];
  const box = el("input", { "data-fill-id": "f", role: "combobox", "aria-label": "处理方式", readonly: "", "aria-expanded": "true", "aria-controls": "l" });
  const list = el("ul", { role: "listbox", id: "l" }, ...["接受 Offer", "暂不处理"].map((text) => ({ ...el("li", { role: "option" }, text), on: { click: () => { pressed.push(text); } } })));
  const h = await filled([el("div", {}, box, list)], [{ fillId: "f", value: "接受 Offer" }]);
  assert.match(h.said, /f：没填上。left_to_user：没有替用户回答「处理方式」.*「接受 Offer」/u);
  assert.deepEqual(pressed, []);
  h.chat.ended(false);
  await delay(20);
  assert.equal(h.forms.view()?.next?.text, "处理方式");
  const field = h.at("f");
  h.pressOn(field);
  await delay(LOOK_MS);
  assert.equal(h.forms.view()?.notice, "press_by_hand", "opening the list is no answer yet");
  field.value = "暂不处理";
  await delay(LOOK_MS);
  assert.equal(h.forms.view()?.notice, "press_by_hand", "nor is what stands there while the list lies open");
  field.setAttribute("aria-expanded", "false");
  await delay(2 * LOOK_MS);
  assert.notEqual(h.forms.view()?.notice, "press_by_hand");
});

test("the list for the user tells apart what they decide, what had an answer already and what failed", async () => {
  const site = { ...el("input", { "data-fill-id": "site", "aria-label": "所在城市" }), value: "北京" };
  const h = await filled([site, radios("谁可以看到我的简历", "所有企业可见", "仅自己可见")],
    [{ fillId: "site", value: "上海" }, { fillId: "r0", checked: true }]);
  assert.match(h.said, /site：没填上。这一项已经有内容/u);
  h.operator.enterReview([{ label: "谁可以看到我的简历", personal: false, fillId: "r0" }, { label: "身份证号", personal: true }]);
  await delay(20);
  assert.deepEqual(h.listed.map(({ label, reason, personal }) => [label, reason ?? (personal ? "personal" : "open")]),
    [["谁可以看到我的简历", "decide"], ["身份证号", "personal"], ["所在城市", "kept"]]);
});

test("once the user has answered, the question is on the list no more", async () => {
  const h = await filled([radios("谁可以看到我的简历", "所有企业可见", "仅自己可见")], [{ fillId: "r0", checked: true }]);
  await delay(20);
  h.pressOn(h.at("r1"));
  await delay(500);
  h.operator.enterReview([]);
  await delay(20);
  assert.deepEqual(h.listed, []);
});

test("a button the assistant knows is not asked of the user as a question, only pressed by the right means", async () => {
  const h = fillWindow({ page: [name, el("button", { type: "button", "data-fill-id": "add" }, "添加教育经历")] });
  await h.start();
  await assert.rejects(h.operator.setChecked("add", true), /not_an_answer.*browser_click_element/u);
  h.chat.ended(false);
  await delay(20);
  assert.notEqual(h.forms.view()?.notice, "press_by_hand");
});

test("what the user has answered is neither changed nor asked again, whichever option the assistant tries next", async () => {
  const h = await filled([radios("谁可以看到我的简历", "所有企业可见", "仅自己可见")], [{ fillId: "r0", checked: true }]);
  h.chat.ended(false);
  await delay(20);
  h.at("r1").checked = true;
  h.pressOn(h.at("r1"));
  await delay(SETTLED_MS);
  h.chat.take(h.handed[1]!.ticket, new AbortController().signal);
  for (const again of ["r0", "r1"]) {
    await assert.rejects(h.operator.setChecked(again, true), /^Error: already_answered/u);
    await assert.rejects(h.operator.clickElement(again), /^Error: already_answered/u);
  }
  assert.deepEqual([h.at("r0").checked, h.at("r1").checked], [false, true]);
  assert.notEqual(h.forms.view()?.notice, "press_by_hand");
  h.operator.enterReview([]);
  await delay(20);
  assert.deepEqual(h.listed, []);
});

test("an answer that the page itself changes is not the user's", async () => {
  const h = fillWindow({ page: [el("select", { "data-fill-id": "s", "aria-label": "是否公开简历" }, el("option", { value: "a" }, "公开"))] });
  await h.start();
  await assert.rejects(h.operator.selectOption("s", "公开"), /left_to_user：没有替用户回答「是否公开简历」/u);
  h.state.page.document.querySelector("[data-fill-id=\"s\"]")!.setAttribute("aria-pressed", "true");
  h.chat.ended(false);
  await delay(2 * LOOK_MS);
  assert.equal(h.forms.view()?.notice, "press_by_hand");
  assert.equal(h.handed.length, 1);
});

test("a button drawn from plain elements is found by its words", () => {
  const drawn = (text: string, style: Record<string, string> = { cursor: "pointer" }): MiniNode => ({ ...el("div", { class: "step-next" }, el("span", {}, text)), style });
  const page = miniPage(drawn("下一步"), drawn("下一步", {}), el("button", {}, el("span", {}, "下一步")), el("p", {}, "填好后点下一步"));
  const found = page.run<string[]>(`(() => { ${DRAWN_BUTTONS_SCRIPT} return drawnButtons(document, (text) => text === '下一步').map((item) => item.tagName + item.className); })()`);
  assert.deepEqual(found, ["DIVstep-next"], "not the text without a hand, nor the words inside a real button");
});

test("a question says in the bar that it is one", () => {
  const facts = { writes: false, waits: false };
  assert.deepEqual(formBarView(null, { ...facts, left: { text: "处理方式", answers: true, count: 2 } }), { form: false, notice: "press_by_hand", more: 1, next: { text: "处理方式", answers: true } });
  assert.deepEqual(formBarView(null, { ...facts, left: { text: "就这份", count: 1 } }), { form: false, notice: "press_by_hand", more: 0, next: { text: "就这份" } });
});
