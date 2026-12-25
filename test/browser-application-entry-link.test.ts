import assert from "node:assert/strict";
import test from "node:test";

import "./support/browser-electron-stub.js";
import { applicationEntryUrl } from "../src/desktop/main/browser/browser-application-entry.js";
import { evaluateClickTarget, type ClickTargetHint } from "../src/desktop/main/browser/browser-click-guards.js";
import { createBrowserClickElementTool } from "../src/tools/browser/browser-click-element.js";

const { BrowserPageOperatorImpl } = await import("../src/desktop/main/browser/browser-page-operator.js");
const { BrowserWriteAccessGate } = await import("../src/desktop/main/browser/browser-write-access-gate.js");

const ORIGIN = "https://jobs.example";
const entry = (text: string, change: Partial<ClickTargetHint> = {}): ClickTargetHint => ({
  tagName: "A", type: null, typeAttribute: null, role: null, ariaLabel: "", text, value: "", name: "", id: "", testId: "", title: "",
  href: `${ORIGIN}/jobs/7/apply`, className: "", download: false, inForm: false, ...change,
});

test("a plain link of the same site to the application form is an address to open", () => {
  for (const text of ["Easy Apply", "Apply", "Apply now", "Apply for this job", "Quick apply", "Apply manually", "申请职位", "立即申请", "申请该岗位", "应聘", "去申请"]) {
    assert.equal(applicationEntryUrl(entry(text), ORIGIN), `${ORIGIN}/jobs/7/apply`, text);
    assert.equal(evaluateClickTarget(entry(text), ORIGIN).allow, false, `${text}: it is still never pressed`);
  }
  assert.ok(applicationEntryUrl(entry("Start application →"), ORIGIN));
  assert.ok(applicationEntryUrl(entry("Easy Apply", { ariaLabel: "Easy Apply to Backend Engineer at Acme" }), ORIGIN));
});

test("anything that may send at once, or leads elsewhere, is left to the user", () => {
  const refused: Array<[string, Partial<ClickTargetHint>?]> = [
    ["Easy Apply", { tagName: "BUTTON", type: "button", typeAttribute: "button", href: "" }], ["申请职位", { href: "javascript:;" }],
    ["申请职位", { role: "button" }], ["Apply", { href: "https://other.example/apply" }], ["Apply", { inForm: true }],
    ["Apply", { editedFields: 3 }], ["Apply", { href: `${ORIGIN}/jobs/7/submit-application` }], ["Apply", { href: `${ORIGIN}/deliver?job=7` }],
    ["投递简历"], ["一键投递"], ["立即投递"], ["提交申请"], ["Submit application"], ["Send application"], ["Apply filters and save"], ["申请记录"],
    ["Apply", { href: `${ORIGIN}/jobs/7/apply?resumeId=33` }], ["申请职位", { href: `${ORIGIN}/api/apply?job=7` }], ["申请职位", { href: `${ORIGIN}/job/apply.do?id=7` }],
  ];
  for (const [text, change] of refused) assert.equal(applicationEntryUrl(entry(text, change), ORIGIN), null, `${text} ${JSON.stringify(change ?? {})}`);
});

test("a link that stays on the page is a button in disguise", () => {
  const here = () => `${ORIGIN}/jobs/7?from=list`;
  assert.equal(applicationEntryUrl(entry("立即申请", { href: `${ORIGIN}/jobs/7?from=list#` }), ORIGIN, here), null);
  assert.equal(applicationEntryUrl(entry("立即申请", { href: `${ORIGIN}/jobs/7?from=list` }), ORIGIN, here), null);
  const route = `${ORIGIN}/jobs/7?from=list#/apply`;
  assert.equal(applicationEntryUrl(entry("立即申请", { href: route }), ORIGIN, here), route, "a page that is one program");
});

function operator(hint: ClickTargetHint) {
  const seen: string[] = [];
  const contents = { isDestroyed: () => false, getURL: () => `${ORIGIN}/jobs/7`, executeJavaScript: async (script: string) => {
    if (script.includes("autocomplete: attr(")) return null;
    if (script.includes("inForm:")) return hint;
    if (script.includes("target.click()")) seen.push("pressed");
    return { ok: true, valueBefore: "", valueAfter: "Lee", label: "Name", elementType: "input" };
  } };
  const page = new BrowserPageOperatorImpl(new BrowserWriteAccessGate(), {
    resolve: () => ({ tabId: "tab-1", origin: ORIGIN, webContents: contents }) as never,
    navigate: (url) => { seen.push(url); },
  }, { start: async () => undefined }, { onGranted() {}, onRevoked() {} }, { pick: async () => [] });
  page.grantWriteAccess("user approved");
  return { page, seen };
}

test("the Agent opens the link without pressing it, and is told to read the page again", async () => {
  const { page, seen } = operator(entry("Easy Apply"));
  const result = await createBrowserClickElementTool(page).execute("call", { fillId: "f" });
  assert.deepEqual(seen, [`${ORIGIN}/jobs/7/apply`]);
  assert.match((result.content[0] as { text: string }).text, /申请表.*重新观察/u);
});

test("a button with the same words is refused and nothing is opened", async () => {
  const { page, seen } = operator(entry("Easy Apply", { tagName: "BUTTON", type: "button", typeAttribute: "button", href: "" }));
  await assert.rejects(page.clickElement("f"), /用户手动点击/u);
  assert.deepEqual(seen, []);
});

test("once something was filled in on the page, the link no longer leads away from it", async () => {
  const { page, seen } = operator(entry("Easy Apply"));
  await page.fillField("name", "Lee");
  assert.equal(page.getFillLog().length, 1);
  await assert.rejects(page.clickElement("f"), /用户手动点击/u);
  assert.deepEqual(seen, []);
});
