import assert from "node:assert/strict";
import test from "node:test";

import "./support/browser-electron-stub.js";

const { createPageOperation } = await import("../src/desktop/main/browser/browser-page-operation.js");

// The card in the chat that lists what is being filled in, with the button to stop there, lives from these reports.
test("what the assistant fills in is reported while it is filled in, and gone with the permission", async () => {
  const progress: Array<[string[], boolean]> = [];
  const webContents = {
    isDestroyed: () => false, getURL: () => "https://hr.example/apply", getTitle: () => "",
    executeJavaScript: async (script: string) => script.includes("autocomplete: attr(") ? null
      : { ok: true, valueBefore: "", valueAfter: "Ada", label: "Name", elementType: "input" },
    executeJavaScriptInIsolatedWorld: async () => null,
  };
  const tab = { id: "tab", view: { webContents }, getState: () => ({ url: "https://hr.example/apply" }) };
  const { operator, review } = createPageOperation(
    { tabs: { activeTab: () => tab, allTabs: () => [tab], tab: () => tab, select: () => undefined }, window: undefined } as never,
    { locale: "zh-CN", theme: "light" } as never,
    { emitFillProgress: (records: Array<{ label: string }>, reviewing: boolean) => { progress.push([records.map(({ label }) => label), reviewing]); },
      emitReviewDecision() {}, emitReviewComplete() {}, emitCaptchaDetected() {} } as never,
    { onReviewed: () => undefined },
  );
  operator.grantWriteAccess("approved");
  await operator.fillField("name", "Ada");
  await operator.fillField("phone", "1");
  assert.deepEqual(progress, [[["Name"], false], [["Name", "Name"], false]]);
  operator.revokeWriteAccess("browser-closed");
  assert.deepEqual(progress.at(-1), [[], false]);
  review.dispose();
});
