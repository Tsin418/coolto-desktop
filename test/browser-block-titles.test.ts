import assert from "node:assert/strict";
import test from "node:test";

import { normalizeSummary, type RawFieldSummary } from "../src/desktop/main/browser/browser-element-summary.js";
import { buildTagElementsScript } from "../src/desktop/main/browser/browser-writer-scripts.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => ({ tag, attrs, children });
const row = (name: string): MiniNode => el("div", { class: "row" }, el("div", {}, name), el("div", {}, el("input")));
const cells = (...names: string[]): MiniNode => el("tr", {}, ...names.flatMap((name) => [el("td", {}, name), el("td", {}, el("input"))]));
const listed = (...nodes: MiniNode[]) => miniPage(...nodes).run<RawFieldSummary[]>(buildTagElementsScript(200)).map(normalizeSummary)
  .filter((item) => item.elementType === "input").map((item) => `${item.section ?? ""}/${item.label}`);

test("a line of its own between the rows of a form titles what follows, also without a heading", () => {
  for (const title of [el("p", {}, el("strong", {}, "家长信息")), el("div", { class: "sub" }, "家长信息")]) {
    assert.deepEqual(listed(el("form", {}, row("姓名"), row("手机"), title, row("邮箱"))), ["/姓名", "/手机", "家长信息/邮箱"]);
  }
  assert.deepEqual(listed(el("details", {}, el("summary", {}, "Additional applicant"), row("Phone"))), ["Additional applicant/Phone"]);
});

test("names, hints and notes of the fields title nothing", () => {
  assert.deepEqual(listed(el("form", {}, el("p", {}, "姓名"), el("input"), el("p", {}, "手机"), el("input"))), ["/姓名", "/手机"]);
  assert.deepEqual(listed(el("form", {}, el("dl", {}, el("dt", {}, "姓名"), el("dd", {}, el("input")), el("dt", {}, "手机"), el("dd", {}, el("input"))))),
    ["/姓名", "/手机"]);
  for (const note of ["带 * 为必填", "请确保手机畅通", "用于接收面试通知", "我们会尽快联系你。", "Fields marked with a star are required"]) {
    assert.deepEqual(listed(el("form", {}, row("姓名"), el("p", {}, note), row("手机"))), ["/姓名", "/手机"], note);
  }
  // Before the form stands the page, not a title of the form.
  assert.deepEqual(listed(el("div", {}, el("p", {}, "上海 全职"), el("form", {}, row("姓名")))), ["/姓名"]);
});

test("rows and cells of a table that span the others title them", () => {
  assert.deepEqual(listed(el("form", {}, el("table", {}, el("tr", {}, el("td", { colspan: "4" }, "应聘者")), cells("姓名", "手机"),
    el("tr", {}, el("td", { colspan: "4" }, "紧急联系人")), cells("姓名", "邮箱")))),
  ["应聘者/姓名", "应聘者/手机", "紧急联系人/姓名", "紧急联系人/邮箱"]);
  const spanned = (title: string, ...names: string[]) => names.map((name, at) =>
    el("tr", {}, ...at ? [] : [el("td", { rowspan: String(names.length) }, title)], el("td", {}, name), el("td", {}, el("input"))));
  assert.deepEqual(listed(el("form", {}, el("table", {}, ...spanned("本人", "姓名", "手机"), ...spanned("法定代表人", "姓名", "邮箱")))),
    ["本人/姓名", "本人/手机", "法定代表人/姓名", "法定代表人/邮箱"]);
  // The heads of the columns are no title.
  assert.deepEqual(listed(el("form", {}, el("table", {}, el("tr", {}, el("td", {}, "姓名"), el("td", {}, "手机")), el("tr", {}, el("td", {}, el("input")), el("td", {}, el("input"))))))
    .map((item) => item.split("/")[0]), ["", ""]);
});

test("a group is titled by what a screen reader hears, and a name before several boxes by that name", () => {
  assert.deepEqual(listed(el("div", { role: "group", "aria-label": "Emergency contact" }, row("First name"), row("Email"))),
    ["Emergency contact/First name", "Emergency contact/Email"]);
  assert.deepEqual(listed(el("form", {}, el("dl", {}, el("dt", {}, "家属"), el("dd", {}, "姓名", el("input"), "邮箱", el("input"))))), ["家属/姓名", "家属/邮箱"]);
});

test("the explanation a field points to is listed, a prompt is not", () => {
  const explained = (text: string) => miniPage(el("div", {}, el("label", { for: "a" }, "Name"), el("input", { id: "a", "aria-describedby": "h" }), el("small", { id: "h" }, text)))
    .run<RawFieldSummary[]>(buildTagElementsScript(200)).map(normalizeSummary)[0]?.hint;
  assert.equal(explained("Name of the person who referred you"), "Name of the person who referred you");
  assert.equal(explained("Select..."), undefined);
});

test("a word after its box names that box: 年 and 月, and a row that begins with a box", () => {
  const years = (...before: MiniNode[]) => listed(el("form", {}, el("div", {}, ...before, el("input"), "年", el("input"), "月"), row("姓名")));
  assert.deepEqual(years(el("div", {}, "入学时间")), ["/入学时间 年", "/入学时间 月", "/姓名"]);
  assert.deepEqual(listed(el("p", {}, el("input"), "姓名", el("input"), "手机", el("input"), "邮箱")), ["/姓名", "/手机", "/邮箱"]);
  assert.deepEqual(listed(el("p", {}, "姓名", el("input"), "手机", el("input"))), ["/姓名", "/手机"]);
});

test("a box in a table without words in its row is named by the head of its column", () => {
  const line = (count: number) => el("tr", {}, ...Array.from({ length: count }, () => el("td", {}, el("input"))));
  const heads = (...names: string[]) => el("tr", {}, ...names.map((name) => el("td", {}, name)));
  assert.deepEqual(listed(el("h3", {}, "教育背景"), el("table", {}, heads("起始时间", "学校名称", "专业", "学历"), line(4), line(4)))
    .map((item) => item.split("/")[1]), ["起始时间", "学校名称", "专业", "学历", "起始时间", "学校名称", "专业", "学历"]);
  assert.deepEqual(listed(el("table", {}, heads("First name", "Last name"), line(2), heads("Manager", "City"), line(2))),
    ["/First name", "/Last name", "/Manager", "/City"]);
});

test("a block gets a number only when another one has its title as well", () => {
  let count = 0;
  const line = (name: string) => { const id = `p${count += 1}`; return el("p", {}, el("label", { for: id }, name), el("input", { id })); };
  const people = (...titles: string[]) => listed(el("form", {}, ...titles.flatMap((title) => [el("h3", {}, title), line("姓名"), line("手机")])));
  assert.deepEqual(people("基本信息", "紧急联系人"), ["基本信息/姓名", "基本信息/手机", "紧急联系人/姓名", "紧急联系人/手机"]);
  assert.deepEqual(people("推荐人", "推荐人"), ["推荐人 #1/姓名", "推荐人 #1/手机", "推荐人 #2/姓名", "推荐人 #2/手机"]);
});
