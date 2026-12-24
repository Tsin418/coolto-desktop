import assert from "node:assert/strict";
import test from "node:test";

import { isUserOnlyFieldText } from "../src/browser/user-only-field-policy.js";
import { isUserOnlyButton } from "../src/browser/user-only-statement.js";
import type { BrowserFieldKind, BrowserPageOperator } from "../src/browser/types.js";
import { applicationFrame } from "../src/desktop/main/browser/browser-embedded-form.js";
import type { RawFieldSummary } from "../src/desktop/main/browser/browser-element-summary.js";
import { readFieldKind } from "../src/desktop/main/browser/browser-field-kind.js";
import { BrowserFieldNames } from "../src/desktop/main/browser/browser-field-state.js";
import { BrowserFormGuide } from "../src/desktop/main/browser/browser-form-guide.js";
import { BrowserMissedFields } from "../src/desktop/main/browser/browser-missed-fields.js";
import { assertNotUserOnlyField } from "../src/desktop/main/browser/browser-user-only-fields.js";
import { buildTagElementsScript } from "../src/desktop/main/browser/browser-writer-scripts.js";
import { changedAnswers } from "../src/desktop/main/browser/browser-written-check.js";
import { createBrowserFillFormTool } from "../src/tools/browser/browser-fill-form.js";
import "./support/browser-electron-stub.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

const { uploadPageFile } = await import("../src/desktop/main/browser/browser-page-file-upload.js");

type Page = ReturnType<typeof miniPage>;
const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => ({ tag, attrs, children });
const styled = (style: Record<string, string>, node: MiniNode): MiniNode => ({ ...node, style });
const contentsOf = (page: Page) => ({
  isDestroyed: () => false, isCrashed: () => false, on: () => undefined, once: () => undefined, off: () => undefined, removeListener: () => undefined,
  executeJavaScript: async (script: string) => page.run(script),
}) as never;
const list = (...nodes: MiniNode[]) => miniPage(...nodes).run<RawFieldSummary[]>(buildTagElementsScript(200));
const mail = (style: Record<string, string> = {}) => styled(style, el("input", { "aria-label": "邮箱" }));

test("fields nobody can see are not offered to be filled", () => {
  assert.equal(list(mail()).length, 1);
  assert.equal(list(styled({ opacity: "0.5" }, el("div", {}, mail()))).length, 1);
  assert.equal(list(mail({ opacity: "0" })).length, 0);
  assert.equal(list(styled({ opacity: "0" }, el("div", {}, mail()))).length, 0);
  assert.equal(list(mail({ opacity: "0", cursor: "pointer" })).length, 0, "calling itself a list changes nothing");
  assert.equal(list(mail({ width: "2", height: "2" })).length, 0);
  assert.equal(list(styled({ height: "3", overflow: "hidden", overflowY: "hidden" }, el("div", {}, mail()))).length, 0);
});

test("a block the page copied gets ids of its own, so its answers do not land in the first block", () => {
  const page = miniPage(...[1, 2].map(() => el("div", {}, el("label", {}, "学校名称"), el("input", { "data-fill-id": "same" }))));
  const ids = page.run<RawFieldSummary[]>(buildTagElementsScript(200)).map(({ fillId }) => fillId);
  assert.equal(ids[0], "same");
  assert.equal(new Set(ids).size, 2);
});

test("a field that disappeared or asks something else by now is not written", async () => {
  const names = new BrowserFieldNames();
  const target = { origin: "https://hr.example", use: "write" } as const;
  const now = (label: string, style: Record<string, string> = {}) =>
    contentsOf(miniPage(styled(style, el("div", {}, el("label", { for: "p" }, label), styled(style, el("input", { id: "p", "data-fill-id": "f" }))))));
  names.note([{ fillId: "f", label: "手机号码" }]);
  await names.assertUnchanged(now("手机号码 *"), "f", target);
  await assert.rejects(names.assertUnchanged(now("推荐人手机号码"), "f", target), /field_changed/u);
  await assert.rejects(names.assertUnchanged(now("手机号码", { display: "none" }), "f", target), /field_hidden/u);
  names.written("f");
  await names.assertUnchanged(now("推荐人手机号码"), "f", target);
});

test("a read-only box that says 立即投递 is a button, not a list to open", async () => {
  const page = miniPage(el("input", { readonly: "", value: "立即投递", "data-fill-id": "f" }));
  await assert.rejects(new BrowserFieldNames().assertUnchanged(contentsOf(page), "f", { origin: null, use: "write" }), /用户自己点/u);
});

test("the whole-form tool answers with buttons, but presses no other one", async () => {
  const row = (question: string) => el("div", {}, el("div", {}, question), el("div", {},
    el("button", { type: "button", "data-fill-id": "yes" }, "是"), el("button", { type: "button" }, "否")));
  const kind = (node: MiniNode, id: string) => readFieldKind(contentsOf(miniPage(node)), id);
  assert.equal(await kind(row("是否接受出差"), "yes"), "button");
  assert.equal(await kind(el("fieldset", {}, el("legend", {}, "是否接受出差"), ...row("").children!.slice(1)), "yes"), "button");
  assert.equal(await kind(el("div", {}, el("button", { type: "button", "data-fill-id": "n" }, "下一步")), "n"), "action");
  assert.equal(await kind(el("div", {}, el("a", { href: "/withdraw", "data-fill-id": "n" }, "撤回")), "n"), "action");
});

test("nothing is ticked, chosen or pressed that was not named", async () => {
  const calls: string[] = [];
  const kinds: Record<string, BrowserFieldKind> = { next: "action", tick: "check", yes: "button", city: "list", name: "text" };
  const did = (name: string) => async (id: string, value?: unknown) => {
    if (value === "火星") throw new Error("option_not_found");
    calls.push(`${name} ${id} ${String(value ?? "")}`.trim());
    return { label: id === "city" ? "意向城市" : "", shown: String(value ?? ""), problem: "", newFields: 0 };
  };
  const operator = { checkWriteAccess: () => ({ ok: true }), fieldKind: async (id: string) => kinds[id] ?? "missing",
    fillField: did("fill"), selectOption: did("select"), setChecked: did("check"), clickElement: did("click") } as unknown as BrowserPageOperator;
  const tool = createBrowserFillFormTool(operator);
  const fill = async (...fields: object[]) => (await (tool.execute as (id: string, args: unknown) =>
    Promise<{ content: { text: string }[] }>)("c", { fields: [{ fillId: "name", value: "林" }, ...fields] })).content[0]!.text;
  for (const item of [{ fillId: "next", checked: true }, { fillId: "next", value: "下一步" }, { fillId: "next", values: ["下一步"] },
    { fillId: "tick" }, { fillId: "tick", value: "否" }, { fillId: "tick", values: ["否"] }, { fillId: "yes", value: "否" }, { fillId: "name", values: ["a"] }]) {
    calls.length = 0;
    assert.match(await fill(item), /填上 1\/2 项/u, JSON.stringify(item));
    assert.deepEqual(calls, ["fill name 林"], JSON.stringify(item));
  }
  const text = await fill({ fillId: "city", values: ["上海", "火星"] });
  assert.match(text, /已选上 上海，从「火星」起没有选上/u);
  assert.match(await fill({ fillId: "city", value: "上海" }), /「意向城市」：已填/u);
});

test("an answer the page changed after it was written is shown as it is now", () => {
  const written = [{ fillId: "a", label: "姓名", valueAfter: "陈晓岚" }, { fillId: "b", label: "电话", valueAfter: "13800000000" },
    { fillId: "c", label: "邮箱", valueAfter: "a@example.com" }, { fillId: "gone", label: "学校", valueAfter: "海岭大学" }]
    .map((item) => ({ ...item, elementType: "input" as const, valueBefore: "", writtenAt: "" }));
  const field = (fillId: string, currentValue?: string) => ({ fillId, elementType: "input", label: "", placeholder: "", required: false,
    ...(currentValue ? { currentValue } : {}) }) as RawFieldSummary;
  const changed = changedAnswers(written, [field("a", "陈晓"), field("b", "138 0000 0000"), field("c")]);
  assert.deepEqual(changed.map(({ fillId, shown }) => [fillId, shown]), [["a", "陈晓"], ["c", ""]]);
});

test("a field that was drawn anew and answered since is not reported as not filled", async () => {
  const missed = new BrowserMissedFields();
  const target = { tabId: "t", webContents: { executeJavaScript: async () => "期望城市", isDestroyed: () => false } as never };
  const fail = () => assert.rejects(missed.watch(target, "old", async () => { throw new Error("no"); }));
  const drawn = (currentValue: string) => [{ fillId: "new", elementType: "select", label: "期望城市", placeholder: "", required: false, currentValue }] as RawFieldSummary[];
  await fail();
  missed.compare("t", drawn(""));
  assert.equal(missed.addTo([], "t")[0]?.fillId, "new", "still open, and found at its new place");
  missed.clear("t");
  await fail();
  missed.compare("t", drawn("上海"));
  assert.deepEqual(missed.addTo([], "t"), []);
});

test("only a visible form of another site is offered, and never an address that acts", () => {
  const frame = (url: string) => ({ url, origin: new URL(url).origin, isDestroyed: () => false });
  const offered = (shown: string[], ...hidden: string[]) => applicationFrame({ mainFrame: {
    ...frame("https://careers.example.test/jobs"), frames: [...shown, ...hidden].map(frame) } } as never, shown);
  const site = "https://forms.example.org";
  assert.equal(offered([`${site}/apply?job=1`]), `${site}/apply?job=1`);
  assert.equal(offered([`${site}/form?position_id=1`]), `${site}/form?position_id=1`);
  for (const url of [`${site}/watch?utm_campaign=jobs`, `${site}/maps?q=Career+Center`, `${site}/apply/submit?resume=1`]) {
    assert.equal(offered([url]), undefined, url);
  }
  assert.equal(offered([`${site}/video`], `${site}/apply/tracker`), undefined, "the hidden frame of the same site");
});

test("the form inside a page is not opened once the tab shows another page, and names its site", async () => {
  let url = "https://careers.example.test/jobs";
  const guide = new BrowserFormGuide({
    page: () => ({ tabId: "t", contents: { getURL: () => url } as never }), goOn: () => undefined, changed: () => undefined,
    read: async () => ({ url, title: "", fields: [], buttons: [], lines: [], hasPassword: false, embedded: "https://forms.example.org/apply" }),
  });
  await guide.look();
  assert.equal(guide.view()?.embedded, "forms.example.org");
  assert.equal(guide.embeddedForm()?.url, "https://forms.example.org/apply");
  url = "https://careers.example.test/other";
  assert.equal(guide.embeddedForm(), undefined);
});

test("agreements, bank accounts and uploads that send at once stay with the user", async () => {
  for (const text of ["我已阅读并同意", "同意《隐私政策》并下一步", "I agree to the privacy policy"]) assert.equal(isUserOnlyButton(text), true, text);
  for (const text of ["查看隐私政策", "接受调剂", "下一步"]) assert.equal(isUserOnlyButton(text), false, text);
  assert.equal(isUserOnlyFieldText("工资卡银行账号"), true);
  assert.equal(isUserOnlyFieldText("中国银行实习经历"), false);
  const row = (question: string) => contentsOf(miniPage(el("div", {}, el("div", {}, question),
    el("div", {}, el("button", { type: "button", "data-fill-id": "y" }, "是"), el("button", { type: "button" }, "否")))));
  await assert.rejects(assertNotUserOnlyField(row("是否同意《隐私政策》和背景调查授权"), "y"), /用户本人/u);
  await assertNotUserOnlyField(row("是否接受出差"), "y");
  const label = (text: string) => ({ origin: null, webContents: { executeJavaScript: async () => text, isDestroyed: () => false } as never });
  let picked = 0;
  const picker = { pick: async () => { picked += 1; return []; } };
  const after = { onUploaded: () => { picked += 1; }, mayWait: () => true };
  await assert.rejects(uploadPageFile(label("上传简历并投递"), "f", picker, undefined, after), /自己在网页上选择/u);
  await assert.rejects(uploadPageFile(label("Upload and apply"), "f", picker, undefined, after), /自己在网页上选择/u);
  assert.equal(picked, 0);
});

test("an uploaded file is noted before the wait, which ends when the access is taken back", async () => {
  const events: string[] = [];
  let granted = true;
  const file = { nodeId: 2, nodeName: "INPUT", attributes: ["type", "file", "data-fill-id", "f"] };
  const contents = {
    isDestroyed: () => false, mainFrame: { origin: "https://hr.example", isDestroyed: () => false, detached: false, framesInSubtree: [],
      executeJavaScript: async () => { events.push("look"); return "busy|"; } },
    executeJavaScript: async () => { events.push("look"); return "busy|"; },
    debugger: { isAttached: () => false, attach: () => undefined, detach: () => undefined, sendCommand: async (method: string) =>
      method === "DOM.getDocument" ? { root: { nodeId: 1, documentURL: "https://hr.example/apply", children: [file] } }
        : method === "DOM.resolveNode" ? { object: { objectId: "o" } } : { result: { value: { ok: true, fileCount: 1 } } } },
  };
  const outcome = await uploadPageFile({ origin: "https://hr.example", webContents: contents as never }, "f",
    { pick: async () => [import.meta.filename] }, undefined, {
      onUploaded: () => { events.length = 0; events.push("noted"); granted = false; }, mayWait: () => granted,
    });
  assert.equal(outcome.cancelled, false);
  assert.deepEqual(events, ["noted"]);
});
