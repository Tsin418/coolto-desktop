import assert from "node:assert/strict";
import test from "node:test";

import "./support/browser-electron-stub.js";

const { BrowserPageOperatorImpl } = await import("../src/desktop/main/browser/browser-page-operator.js");
const { BrowserReviewOrchestrator } = await import("../src/desktop/main/browser/browser-review-orchestrator.js");
const { BrowserWriteAccessGate } = await import("../src/desktop/main/browser/browser-write-access-gate.js");

function harness() {
  const overlaysOn: string[] = [];
  const contents = (tabId: string) => ({
    isDestroyed: () => false,
    executeJavaScript: async (script: string) => script.includes("autocomplete: attr(") ? null
      : { ok: true, valueBefore: "", valueAfter: "x", label: "Name", elementType: "input" },
    insertCSS: async () => { overlaysOn.push(tabId); return "css"; },
    removeInsertedCSS: async () => undefined,
    executeJavaScriptInIsolatedWorld: async () => ({ injected: true }),
  });
  const tabs = new Map(["tab-a", "tab-b"].map((tabId) =>
    [tabId, { tabId, origin: `https://${tabId}.example`, webContents: contents(tabId) }]));
  let active = "tab-a";
  const operator: InstanceType<typeof BrowserPageOperatorImpl> = new BrowserPageOperatorImpl(
    new BrowserWriteAccessGate(), { resolve: () => tabs.get(active) as never },
    { start: (records) => review.startReview(records) },
    { onGranted() {}, onRevoked() {} }, { pick: async () => [] },
  );
  const review: InstanceType<typeof BrowserReviewOrchestrator> = new BrowserReviewOrchestrator({
    operator, activeWebContents: () => tabs.get(active)!.webContents as never,
    showTab: (tabId: string) => { active = tabId; },
    presentation: () => ({ locale: "zh-CN", theme: "light" }) as never,
    emitFillProgress() {}, emitReviewDecision() {}, emitReviewComplete() {}, emitCaptchaDetected() {},
  });
  return {
    operator, review, overlaysOn,
    look(tabId: string) { active = tabId; },
    activeTab: () => active,
    use(tabId: string) { active = tabId; operator.grantWriteAccess("approved"); },
  };
}

test("finishing a review clears the reviewed tab, not the tab granted meanwhile", async () => {
  const h = harness();
  h.use("tab-b");
  await h.operator.fillField("b-name", "Ada");
  h.use("tab-a");
  await h.operator.fillField("a-name", "Ada");
  h.operator.enterReview();
  h.use("tab-b"); // a managed task grants again before each tool call
  h.operator.exitReview();
  assert.deepEqual(h.operator.getFillLog().map((record) => record.fillId), ["b-name"],
    "the other tab's writes were never reviewed");
  h.use("tab-a");
  assert.deepEqual(h.operator.getFillLog(), []);
  h.review.dispose();
});

test("aborting while another tab is in front reviews the page that was filled", async () => {
  const h = harness();
  h.use("tab-a");
  await h.operator.fillField("a-name", "Ada");
  h.look("tab-b");
  h.review.abortFill();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(h.overlaysOn, ["tab-a"]);
  assert.equal(h.activeTab(), "tab-a");
  h.review.dispose();
});
