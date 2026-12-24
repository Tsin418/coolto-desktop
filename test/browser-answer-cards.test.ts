import assert from "node:assert/strict";
import test from "node:test";

import type { BrowserFieldKind, BrowserPageOperator } from "../src/browser/types.js";
import { BrowserChoiceWatcher } from "../src/desktop/main/browser/browser-choice-watcher.js";
import { readFieldKind } from "../src/desktop/main/browser/browser-field-kind.js";
import { OVERLAY_FIELD_RUNTIME_SCRIPT } from "../src/desktop/main/browser/browser-overlay-script-fields.js";
import { buildClickScript } from "../src/desktop/main/browser/browser-writer-actions.js";
import { createBrowserFillFormTool } from "../src/tools/browser/browser-fill-form.js";
import { miniPage, type MiniElement, type MiniNode } from "./support/mini-dom.js";

// Cards and tags without an input behind them: what is an answer, what is a command, and what a press really did.

type OnClick = (event: unknown, pressed: MiniElement) => void;
const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => ({ tag, attrs, children });
const contentsOf = (page: ReturnType<typeof miniPage>) => ({
  isDestroyed: () => false, isCrashed: () => false, on: () => undefined, once: () => undefined, off: () => undefined, removeListener: () => undefined,
  executeJavaScript: async (script: string) => page.run(script),
}) as never;
/** A question with a row of cards; the first one carries the fill id `f`. */
const cards = (asked: string, texts: string[], kind = "radio-card", click: OnClick = () => undefined, first: MiniNode[] = []) => miniPage(
  el("div", {}, el("div", {}, asked), el("div", {}, ...texts.map((text, at): MiniNode => ({
    tag: "div", attrs: { class: kind, ...(at ? {} : { "data-fill-id": "f" }) }, style: { cursor: "pointer" },
    children: [text, ...(at ? [] : first)], on: { click },
  })))));
const kindOf = (page: ReturnType<typeof miniPage>) => readFieldKind(contentsOf(page), "f");

test("only cards that answer something may be pressed as an answer", async () => {
  assert.equal(await kindOf(cards("到岗时间", ["随时", "一周内"])), "button");
  assert.equal(await kindOf(cards("Work type", ["Back-end", "Front-end"], "tagItem")), "button");
  assert.notEqual(await kindOf(cards("我的附件简历", ["删除", "重命名"], "option")), "button");
  assert.notEqual(await kindOf(cards("Your application", ["Withdraw application", "Edit"], "option")), "button");
  assert.notEqual(await kindOf(cards("Stages", ["Screening", "Interview"], "stage-link")), "button", "\"stage\" only contains \"tag\"");
  assert.notEqual(await kindOf(cards("套餐", ["月卡", "年卡"], "checkout-item")), "button");
  assert.notEqual(await kindOf(cards("出生日期", ["请选择年", "请选择月"], "option-box")), "button");
  assert.notEqual(await kindOf(cards("技能", ["Java", "Go"], "tag", undefined, [el("i", { class: "icon-close" })])), "button");
  assert.notEqual(await kindOf(cards("确定删除这段工作经历吗？", ["确定", "再看看"], "option")), "button");
  assert.equal(await kindOf(cards("是否提交过我司的申请？", ["是的", "没有"], "option")), "button");
});

test("an answer that is picked already is not pressed again, and a personal one is not told", async () => {
  const firstPicked = (asked: string, texts: string[]) => {
    const page = cards(asked, texts);
    page.document.querySelector("[data-fill-id]")!.setAttribute("class", "radio-card is-active");
    return page;
  };
  assert.equal(await kindOf(firstPicked("到岗时间", ["随时", "一周内"])), "picked");
  await assert.rejects(kindOf(firstPicked("性别", ["男", "女"])), /sensitive_field/u);
  assert.equal(await kindOf(cards("到岗时间", ["随时", "一周内"], "radio-card not-selected")), "button");
  assert.equal(await kindOf(cards("到岗时间", ["随时", "一周内"], "radio-card active")), "action", "the class says nothing where all have it");
  const pressed: string[] = [];
  const operator = {
    checkWriteAccess: () => ({ ok: true }),
    fieldKind: async (): Promise<BrowserFieldKind> => "picked",
    clickElement: async (id: string) => { pressed.push(id); return { openedTabIds: [] }; },
  } as unknown as BrowserPageOperator;
  const tool = createBrowserFillFormTool(operator);
  const said = JSON.stringify(await tool.execute("c", { fields: [{ fillId: "f", checked: true }] } as never, undefined, undefined));
  assert.match(said, /本来就选中/u);
  assert.deepEqual(pressed, []);
});

const press = (page: ReturnType<typeof miniPage>) => new BrowserChoiceWatcher().around(contentsOf(page), "tab-1", "f",
  async () => { page.run(buildClickScript("f", "click")); });

test("an answer counts as given only when the page shows it", async () => {
  await assert.rejects(press(cards("到岗时间", ["随时", "一周内"])), /not_selected/u);
  const mark: OnClick = (_event, pressed) => pressed.setAttribute("class", "radio-card is-active");
  assert.equal((await press(cards("到岗时间", ["随时", "一周内"], "radio-card", mark)))?.meta.valueAfter, "随时");
  await assert.rejects(press(cards("到岗时间", ["随时", "一周内"], "radio-card", (event, pressed) => {
    mark(event, pressed);
    setTimeout(() => pressed.setAttribute("class", "radio-card"), 10);
  })), /not_selected/u);
});

test("a second press that takes the answer back is recorded as no answer", async () => {
  const toggle: OnClick = (_event, pressed) => pressed.setAttribute("class", pressed.className.includes("is-active") ? "tag" : "tag is-active");
  const page = cards("技能标签", ["Java", "Go"], "tag", toggle);
  assert.equal((await press(page))?.meta.valueAfter, "Java");
  const again = await press(page);
  assert.equal(again?.meta.valueBefore, "Java");
  assert.equal(again?.meta.valueAfter, "");
});

test("the review points at the answers and not at the wide box around them", () => {
  const at = (text: string, left: string, width: string): MiniNode => ({ tag: "div", style: { left, top: "50", width, height: "30" }, children: [text] });
  const page = miniPage({ tag: "div", attrs: { "data-fill-id": "grp-f" }, style: { left: "20", top: "50", width: "960", height: "30" },
    children: [at("随时", "20", "60"), at("一周内", "90", "80")] });
  const rect = page.run<{ left: number; right: number; width: number }>(`(() => { ${OVERLAY_FIELD_RUNTIME_SCRIPT}
    return findField('grp-f').getBoundingClientRect(); })()`);
  assert.deepEqual([rect.left, rect.right, rect.width], [20, 170, 150]);
});
