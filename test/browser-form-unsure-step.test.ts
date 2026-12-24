import assert from "node:assert/strict";
import test from "node:test";

import { evaluateClickTarget, type ClickTargetHint } from "../src/desktop/main/browser/browser-click-guards.js";
import { buildClickHintScript } from "../src/desktop/main/browser/browser-click-hint-script.js";
import { BrowserFillLog } from "../src/desktop/main/browser/browser-fill-log.js";
import { moreStepsFollow, whereItLeads } from "../src/desktop/main/browser/browser-next-step.js";
import { miniPage, type MiniNode } from "./support/mini-dom.js";

const el = (tag: string, attrs: Record<string, string> = {}, ...children: (MiniNode | string)[]): MiniNode => ({ tag, attrs, children });
const next = (text = "下一步", attrs: Record<string, string> = {}) => el("button", { type: "button", "data-fill-id": "next", ...attrs }, text);
const field = (label: string, attrs: Record<string, string> = {}) => el("input", { "aria-label": label, "data-fill-id": label, ...attrs });
const jobs = (link = true) => el("ul", { class: "job-list" }, ...["前端工程师", "数据分析师", "产品经理", "测试工程师"].map((title, i) =>
  el("li", { class: "job-item" }, link ? el("a", { href: `/job/${i}` }, title) : el("b", {}, title), el("p", {}, "星河科技 · 上海 · 20-30K"))));
const days = () => el("div", { class: "days" }, ...Array.from({ length: 31 }, (_, i) => el("span", {}, String(i + 1))));
const hintOf = (children: MiniNode[], written: string[] = []) =>
  miniPage(...children).run<ClickTargetHint>(buildClickHintScript("next", written));
const verdict = (...children: MiniNode[]) => evaluateClickTarget(hintOf(children));

test("next is the user's on a form that does not say whether a step follows", () => {
  const pages: [string, MiniNode[]][] = [
    ["a text field", [field("为什么想加入我们"), next()]],
    ["a list to choose from", [el("select", { "aria-label": "来源" }), next()]],
    ["a yes or no", [el("input", { type: "radio", name: "q" }), next("Next")]],
    ["a resume", [el("div", {}, el("input", { type: "file" })), next("Continue")]],
    ["next to a list of jobs", [field("姓名"), field("手机"), next(), jobs()]],
    ["a counter of characters", [el("textarea", { "aria-label": "自我评价" }), el("div", {}, el("span", {}, "12/500"), next())]],
    ["a check of the answers", [el("h1", {}, "请核对你的申请信息"), el("p", {}, "姓名：陈晓岚"), next("继续")]],
    ["answers drawn as buttons", [el("div", {}, el("p", {}, "是否接受出差？"), el("div", {}, el("button", {}, "是"), el("button", {}, "否"))), next()]],
  ];
  for (const [name, children] of pages) {
    const { allow, reason } = verdict(...children);
    assert.equal(allow, false, name);
    assert.match(reason ?? "", /没有写明后面还有步骤.+用户核对后自己点/u, name);
  }
});

test("next is pressed on a form whose steps go on, and its last one is the user's again", () => {
  const bar = (at: number, ...names: string[]) => el("ul", { class: "steps" }, ...names.map((name, i) => el("li", i === at ? { class: "active" } : {}, name)));
  assert.equal(verdict(el("p", {}, "第 1 步，共 3 步"), field("姓名"), next()).allow, true);
  assert.equal(verdict(field("姓名"), next("下一步（1/3）")).allow, true);
  assert.equal(verdict(bar(0, "基本信息", "教育经历", "附加信息"), field("姓名"), next()).allow, true);
  assert.equal(verdict(bar(1, "基本信息", "附加信息", "完成"), field("姓名"), next()).allow, false, "only the end follows");
  assert.equal(verdict(bar(0, "投递简历", "笔试", "面试", "录用"), field("姓名"), next()).allow, false, "what the company does then");
  assert.equal(verdict(field("姓名"), next("下一步（3/3）")).allow, false);
});

test("the next page of a list, the next month and adding something are no steps of a form", () => {
  const filters = [field("搜索职位、公司"), el("select", { "aria-label": "城市" }), el("input", { type: "checkbox", "aria-label": "只看校招" })];
  assert.equal(verdict(...filters, jobs(), next("下一页")).allow, true, "a list with filters");
  assert.equal(verdict(jobs(false), next("下一页")).allow, true, "a list without fields");
  assert.equal(verdict(field("到岗日期"), el("div", { class: "calendar" }, el("div", {}, "2027年1月", next("Next")), days())).allow, true);
  for (const text of ["添加教育经历", "继续添加", "展开更多", "下个月", "Next month"]) {
    assert.equal(verdict(field("姓名"), next(text)).allow, true, text);
  }
  assert.equal(verdict(field("姓名"), field("手机"), next("下一页")).allow, false, "the pages of a form are called that too");
});

test("a list never lends its next page to a button that goes on", () => {
  assert.equal(verdict(field("姓名"), jobs(), next("下一步")).allow, false);
});

test("a page the assistant filled in stays a form when its fields are gone", () => {
  const saved = [el("p", {}, "海岭大学 计算机科学"), next()];
  assert.equal(evaluateClickTarget(hintOf(saved)).allow, true);
  assert.equal(evaluateClickTarget(hintOf(saved, ["school"])).allow, false);
});

test("a page without questions after a page that was filled in may be the last one of the form", () => {
  const around = { typed: 0, chosen: 0, gone: false, turns: "" as const, afterForm: true };
  assert.equal(evaluateClickTarget({ ...hintOf([el("h1", {}, "申请概览"), next("继续")]), around }).allow, false);
  assert.equal(evaluateClickTarget({ ...hintOf([jobs(), next("下一页")]), around: { ...around, turns: "rows" } }).allow, true, "a list on the same site");
  assert.equal(evaluateClickTarget({ ...hintOf([el("p", {}, "第 2 步，共 3 步"), next()]), around }).allow, true);
});

test("a page that cannot be read is taken for a form", () => {
  const hint: ClickTargetHint = {
    tagName: "BUTTON", type: "button", typeAttribute: "button", role: null, ariaLabel: "", text: "下一步", value: "", name: "", id: "",
    testId: "", title: "", href: "", className: "", download: false, inForm: false,
  };
  assert.equal(whereItLeads(hint), "unsure");
  assert.equal(whereItLeads({ ...hint, around: null }), "unsure");
  assert.equal(whereItLeads({ ...hint, around: { typed: 0, chosen: 0, gone: false, turns: "" } }), "elsewhere");
  const icon = { ...hint, text: "", reaches: [hint] };
  assert.equal(evaluateClickTarget({ ...icon, around: { typed: 1, chosen: 0, gone: false, turns: "" } }).allow, false, "an icon inside the button");
});

test("counts that are not the steps of this form promise no further one", () => {
  for (const steps of [["12/500"], ["已上传 1/3"], ["Page 1 of 2"], ["bar 3/10"], ["已完成 2/3 步"], ["3 of 4 steps completed"],
    ["步骤 1/3", "步骤 2/3"], ["申请流程共3步，第1步：填写资料；第2步：测评；第3步：面试"], ["step 2/3 > 投递成功"]]) {
    assert.equal(moreStepsFollow({ steps }), false, steps.join());
  }
  for (const steps of [["第 1 步，共 3 步"], ["step 1/3 > 教育经历 > 附加信息"], ["Step 2 of 5"], ["near: Page 1 of 3"], ["1 of 4 steps completed"]]) {
    assert.equal(moreStepsFollow({ steps }), true, steps.join());
  }
});

test("what was filled in is remembered for its page only, also after the review", () => {
  const log = new BrowserFillLog();
  const write = (fillId: string, label: string, url: string) =>
    log.record(fillId, { elementType: "input", label, valueBefore: "", valueAfter: "x" }, "tab", url);
  write("a", "姓名", "https://hr.example/apply?step=1");
  write("b", "搜索职位", "https://hr.example/apply?step=1");
  log.clear();
  assert.deepEqual(log.writtenHere("tab", "https://hr.example/apply?step=2"), ["a"], "steps may differ in the query only");
  assert.deepEqual(log.writtenHere("tab", "https://hr.example/jobs"), []);
  assert.deepEqual(log.writtenHere("other", "https://hr.example/apply"), []);
  assert.deepEqual(["https://hr.example/check", "https://jobs.example/apply"].map((url) => log.writtenOnSite("tab", url)), [true, false]);
  assert.equal(log.writtenOnSite("other", "https://hr.example/apply"), false);
  write("c", "学校", "https://hr.example/apply#/education");
  assert.deepEqual(log.writtenHere("tab", "https://hr.example/apply#/education"), ["c"]);
});
