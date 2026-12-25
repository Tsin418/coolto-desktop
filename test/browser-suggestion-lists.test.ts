import assert from "node:assert/strict";
import test from "node:test";

import { evaluateClickTarget, type ClickTargetHint } from "../src/desktop/main/browser/browser-click-guards.js";
import { fillPageField } from "../src/desktop/main/browser/browser-content-writer.js";
import { buildOpenListScript, type PageListView } from "../src/desktop/main/browser/browser-list-scripts.js";
import { meaningOf } from "../src/desktop/main/browser/browser-next-step.js";
import { BrowserPageClick } from "../src/desktop/main/browser/browser-page-click.js";
import { buildClickScript } from "../src/desktop/main/browser/browser-writer-actions.js";
import { describeWrite } from "../src/tools/browser/write-tool-helpers.js";
import { miniPage, type MiniElement, type MiniNode } from "./support/mini-dom.js";

const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => ({ tag, attrs, children });
const contentsOf = (page: ReturnType<typeof miniPage>) => ({
  isDestroyed: () => false, isCrashed: () => false, on: () => undefined, once: () => undefined, off: () => undefined, removeListener: () => undefined,
  getURL: () => "https://jobs.example/apply", executeJavaScript: async (script: string) => page.run(script),
}) as never;

/** A text field that shows suggestions while someone types. */
function city(suggestions: string[], keepsOwnText = true) {
  const layer: Record<string, string> = { position: "absolute", top: "40", display: "none" };
  let field: MiniElement | undefined;
  let picked = "";
  const page = miniPage(el("div", {}, el("label", { for: "s" }, "所在城市"), {
    ...el("input", { id: "s", type: "text", class: "autocomplete-input", "data-fill-id": "f" }), value: "",
    on: {
      input: (_event, at) => { field = at; layer.display = "block"; },
      blur: (_event, at) => { if (!keepsOwnText && at.value !== picked) at.value = ""; },
    },
  }), { tag: "ul", style: layer, children: suggestions.map((text): MiniNode => ({ tag: "li", children: [text], on: { click: () => {
    picked = text;
    field!.value = text;
    layer.display = "none";
  } } })) });
  return { page, picked: () => picked, value: () => page.document.querySelector("[data-fill-id]")!.value };
}

test("a suggestion that says the same is picked", async () => {
  const { page, picked } = city(["上海市", "上海路"]);
  const meta = await fillPageField(contentsOf(page), "f", "上海市");
  assert.equal(picked(), "上海市");
  assert.equal(meta.offered, undefined);
});

test("a text the list does not know stays, and the model hears what the list offered", async () => {
  const { page, value } = city(["Shanghai, China", "Shanghai Road"]);
  const meta = await fillPageField(contentsOf(page), "f", "Shanghai");
  assert.equal(value(), "Shanghai");
  assert.deepEqual(meta.offered, ["Shanghai, China", "Shanghai Road"]);
  assert.match(describeWrite({ label: "", shown: "Shanghai", problem: "", newFields: 0, offered: meta.offered! }, "Shanghai"), /文字已保留.*Shanghai, China/u);
});

test("a field that drops a text of one's own is reported as not filled", async () => {
  const { page, value } = city(["Shanghai, China"], false);
  await assert.rejects(fillPageField(contentsOf(page), "f", "Shanghai"), /option_not_found.*Shanghai, China/su);
  assert.equal(value(), "");
});

test("answers that only sound like a notice of the list can be picked", async () => {
  const answers = ["暂无", "No location preference", "Searching for my first job", "无"];
  const notices = ["Loading...", "Searching", "No results found", "No options", "Type to search", "加载中…", "暂无数据", "没有找到匹配的选项"];
  let isOpen = false;
  const layer: Record<string, string> = { position: "absolute", top: "40", display: "none" };
  const page = miniPage(el("div", {}, el("div", {}, "求职意向"), { ...el("div", { "data-fill-id": "f", tabindex: "0" }, "请选择"),
    style: { cursor: "pointer" }, on: { click: () => { isOpen = true; layer.display = "block"; } } }),
  { tag: "ul", style: layer, children: [...answers, ...notices].map((text) => el("li", {}, text)) });
  const view = await page.run<Promise<PageListView>>(buildOpenListScript("f", "f"));
  assert.equal(isOpen, true);
  assert.deepEqual(Array.from(view.entries, ({ text }) => text), answers);
});

const hint = (patch: Partial<ClickTargetHint>): ClickTargetHint => ({
  tagName: "BUTTON", type: "button", typeAttribute: "button", role: null, ariaLabel: "", text: "", value: "", name: "", id: "",
  testId: "", title: "", href: "", className: "", download: false, inForm: false, ...patch,
});
const allowed = (patch: Partial<ClickTargetHint>) => evaluateClickTarget(hint(patch), "https://jobs.example").allow;

test("an entry that opens another page is no answer", async () => {
  const judge = (answer: ClickTargetHint) => new BrowserPageClick({} as never, {} as never, { writtenHere: () => [], list: () => [] } as never)
    .assertAllowed({ tabId: "t", origin: "https://jobs.example", webContents: { isDestroyed: () => false, getURL: () => "", executeJavaScript: async () => answer } } as never, "f");
  await judge(hint({ tagName: "A", text: "上海", href: "https://jobs.example/apply#" }));
  await assert.rejects(judge(hint({ tagName: "A", text: "上海", leaves: true })), /leaves_page/u);
  await assert.rejects(judge(hint({ tagName: "LI", text: "上海", reaches: [hint({ tagName: "A", text: "上海", leaves: true })] })), /leaves_page/u);
  const link = (href: string) => {
    const page = miniPage(el("a", { "data-fill-id": "f" }, "上海"));
    Object.assign(page.document.querySelector("a")!, { href });
    Object.assign(page.document, { URL: "https://jobs.example/apply" });
    return page.run<ClickTargetHint>(buildClickScript("f", "read")).leaves;
  };
  assert.equal(link("https://jobs.example/job/9"), true);
  assert.equal(link("https://jobs.example/apply#city"), false);
  assert.equal(link("javascript:void(0)"), false);
});

test("a yes under a question on the page that would send now is the user's", () => {
  for (const asks of ["资料已保存，是否立即提交申请？", "确认投递吗", "Ready to submit your application now?", "Submit application now?"]) {
    assert.equal(allowed({ text: /[a-z]/iu.test(asks) ? "Yes" : "是", asks }), false, asks);
  }
  for (const asks of ["是否提交过我司的申请？", "您现在申请的岗位是否接受调剂？", "是否提交的材料均为本人作品？", "Have you ever submitted an application to us?",
    "Do you need a visa to apply for jobs now or in the future?"]) {
    assert.equal(allowed({ text: /[a-z]/iu.test(asks) ? "Yes" : "是", asks }), true, asks);
  }
  const page = miniPage(el("div", {}, el("p", {}, "是否立即提交申请？"),
    el("div", {}, el("button", { type: "button", "data-fill-id": "f" }, "是"), el("button", { type: "button" }, "否"))));
  assert.match(page.run<ClickTargetHint>(buildClickScript("f", "read")).asks ?? "", /是否立即提交申请/u);
});

test("\"done\" beside \"back\" is a step of the page and not an answer", () => {
  const read = (other: string) => {
    const page = miniPage(el("form", {}, el("div", { class: "b", "data-fill-id": "f" }, "完成"), el("div", { class: "b" }, other)));
    return page.run<ClickTargetHint>(buildClickScript("f", "read")).isAnswer;
  };
  assert.notEqual(read("返回"), true);
  assert.notEqual(read("上一步"), true);
});

test("a sentence names a button also as \"proceeding\", but never inside another word", () => {
  const says = (text: string, beside: string) => meaningOf(hint({ text, beside }));
  assert.notEqual(says("Proceed", "Proceeding means you accept the terms of use"), "");
  assert.notEqual(says("Continue", "Continuing means you agree to our privacy policy"), "");
  assert.notEqual(says("Start", "Starting the assessment means you consent to being recorded"), "");
  assert.equal(says("on", "Can you confirm that everything in this application is true"), "");
});

test("what a pressed field opens is read as its list, also when the field shows only a sign", async () => {
  const pointer = { cursor: "pointer" };
  const page = miniPage(el("div", { class: "form-item" }, el("label", {}, "是否接受出差"), { ...el("div", { class: "s-select", "data-fill-id": "field" }, "--"), style: pointer }),
    el("div", {}, el("label", {}, "姓名"), el("input", { type: "text" })),
    el("div", { class: "dropdown", style: "position:absolute" }, el("ul", {}, { ...el("li", { "data-fill-id": "yes" }, "接受"), style: pointer }, { ...el("li", {}, "不接受"), style: pointer })));
  const scripts: string[] = [];
  const contents = { ...(contentsOf(page) as object), executeJavaScript: async (script: string) => { scripts.push(script); return page.run(script); } } as never;
  const choices = { openField: () => null, around: async (_c: unknown, _t: string, _f: string, act: () => Promise<void>) => { await act(); return null; } };
  const click = new BrowserPageClick({} as never, choices as never, { writtenHere: () => [], writtenOnSite: () => false, list: () => [] } as never);
  const ctx = { tabId: "t", origin: "https://jobs.example", webContents: contents } as never;
  await click.click(ctx, "field");
  await click.click(ctx, "yes").catch(() => undefined);
  assert.ok(scripts.some((script) => script.includes('"yes"') && script.includes('"field"')), "the list is read together with its field");
});
