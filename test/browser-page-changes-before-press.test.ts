import assert from "node:assert/strict";
import test from "node:test";

import { BrowserChoiceWatcher } from "../src/desktop/main/browser/browser-choice-watcher.js";
import { fillPageField, readClickTargetHint, selectPageOption } from "../src/desktop/main/browser/browser-content-writer.js";
import { buildSetCheckedScript } from "../src/desktop/main/browser/browser-check-script.js";
import { actOnWhatWasSeen, PageChangedError } from "../src/desktop/main/browser/browser-write-result.js";
import { buildClickScript } from "../src/desktop/main/browser/browser-writer-actions.js";
import { miniPage, type MiniElement, type MiniNode } from "./support/mini-dom.js";

// The page can put something else in place of an element between the look at it and the press.

const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => ({ tag, attrs, children });
const contentsOf = (page: ReturnType<typeof miniPage>) => ({ executeJavaScript: async (script: string) => page.run<unknown>(script) }) as never;
const says = (element: MiniElement, text: string) => { element.childNodes.splice(0, element.childNodes.length, text); };

function buttonPage(onHover?: (button: MiniElement) => void) {
  const pressed: string[] = [], downs: string[] = [];
  const page = miniPage({ ...el("button", { type: "button", "data-fill-id": "b" }, "展开更多"), on: {
    click: (_event, button) => pressed.push(button.innerText), pointerdown: () => downs.push("down"), ...(onHover ? { mouseover: (_event, button) => onHover(button) } : {}),
  } });
  const press = (seen: string) => page.run<{ ok: boolean; reason?: string }>(buildClickScript("b", "click", [], seen));
  return { page, pressed, downs, press, button: page.document.querySelector("button")!, look: async () => (await readClickTargetHint(contentsOf(page), "b"))!.seen! };
}

test("a button that says something else by now is not pressed", async () => {
  const { pressed, press, button, look } = buttonPage();
  const seen = await look();
  says(button, "提交申请");
  assert.equal(press(seen).reason, "changed");
  assert.deepEqual(pressed, []);
  says(button, "展开更多");
  assert.equal(press(seen).ok, true);
  assert.deepEqual(pressed, ["展开更多"]);
});

test("nor one that changes as soon as the mouse is on it", async () => {
  const { pressed, downs, press, look } = buttonPage((button) => says(button, "立即投递"));
  assert.equal(press(await look()).reason, "changed");
  assert.deepEqual([pressed, downs], [[], []], "some pages act on the mouse button going down");
});

test("a running number on a button is no change", async () => {
  const { pressed, press, button, look } = buttonPage();
  says(button, "刷新 (59)");
  const seen = await look();
  says(button, "刷新 (58)");
  assert.equal(press(seen).ok, true);
  assert.equal(pressed.length, 1);
});

test("what changed is judged once more, and only what was judged is pressed", async () => {
  const acted: string[] = [];
  const act = async (seen: string) => { acted.push(seen); if (seen === "old") throw new PageChangedError(); return seen; };
  assert.equal(await actOnWhatWasSeen("old", async () => "new", act), "new");
  assert.deepEqual(acted, ["old", "new"]);
  await assert.rejects(actOnWhatWasSeen("old", async () => { throw new Error("疑似提交"); }, act), /疑似提交/u);
  await assert.rejects(actOnWhatWasSeen("old", async () => "old", act), PageChangedError);
});

test("a box whose words became a consent is not ticked", async () => {
  const page = miniPage(el("label", {}, el("input", { type: "checkbox", "data-fill-id": "c" }), el("span", {}, "接受出差")));
  const box = page.document.querySelector("input")! as MiniElement & { labels?: MiniElement[] };
  box.labels = page.document.querySelectorAll("label");
  const seen = (await readClickTargetHint(contentsOf(page), "c"))!.seen!;
  says(page.document.querySelector("span")!, "我已阅读并同意《隐私政策》");
  const result = await page.run<Promise<{ reason?: string }>>(buildSetCheckedScript("c", true, seen));
  assert.equal(result.reason, "changed");
  assert.equal(box.checked, false);
});

test("a field that asks something else once it is entered is not written", async () => {
  const page = miniPage(el("div", {}, el("label", { for: "n" }, "姓名"), el("input", { id: "n", "data-fill-id": "f" })));
  const input = page.document.querySelector("input")!;
  input.focus = () => { page.document.activeElement = input; says(page.document.querySelector("label")!, "身份证号"); };
  await assert.rejects(fillPageField(contentsOf(page), "f", "林知夏", undefined, "姓名"), PageChangedError);
  assert.equal(input.value, "");
});

test("the entry of a native list is judged before it is chosen", async () => {
  const chosen: string[] = [];
  const contents = { executeJavaScript: async (script: string) => {
    if (!script.includes("judge_entry")) return false;
    const judged = /entry !== (null|"[^"]*")/u.exec(script)![1]!;
    if (judged === "null") return { ok: false, reason: "judge_entry", entry: script.includes('"send"') ? "提交申请" : "一周内" };
    chosen.push(judged);
    return { ok: true, elementType: "select", label: "到岗时间", valueAfter: JSON.parse(judged) };
  } } as never;
  await assert.rejects(selectPageOption(contents, "s", "send"), /不是答案/u);
  assert.equal((await selectPageOption(contents, "s", "week")).valueAfter, "一周内");
  assert.deepEqual(chosen, ['"一周内"']);
});

/** Answers the page draws anew after every press; `picks` is the one it then shows as picked. */
function redrawn(picks: string | null) {
  const attrs = (text: string, now: string | null) => ({ type: "button", "aria-pressed": String(text === now) });
  const draw = (now: string | null, ids = false) => miniPage(el("div", {}, el("div", {}, "是否接受出差"), el("div", {},
    ...["是", "否"].map((text) => el("button", { ...attrs(text, now), ...(ids ? { "data-fill-id": text } : {}) }, text)))));
  let page = draw(null, true);
  const contents = { executeJavaScript: async (script: string) => page.run<unknown>(script) } as never;
  return () => new BrowserChoiceWatcher().around(contents, "tab", "是", async () => { page = draw(picks); });
}

test("an answer is looked up again after the page drew the question anew", async () => {
  assert.equal((await redrawn("是")())?.meta.valueAfter, "是");
  await assert.rejects(redrawn(null)(), /not_selected/u);
  await assert.rejects(redrawn("否")(), /not_selected/u);
});
