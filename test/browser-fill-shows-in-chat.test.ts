import assert from "node:assert/strict";
import test from "node:test";

import "./support/browser-electron-stub.js";

const { LOCAL_FILL } = await import("../src/desktop/main/browser/browser-fill-consent.js");
const { createPageOperation } = await import("../src/desktop/main/browser/browser-page-operation.js");

// The card in the chat that lists what is being filled in, with the button to stop there, lives from these reports.
function setup() {
  const progress: Array<[string[], boolean]> = [];
  const page = { closed: false, onWritten: (): void => undefined };
  const webContents = {
    isDestroyed: () => page.closed, getURL: () => "https://hr.example/apply", getTitle: () => "",
    executeJavaScript: async (script: string) => {
      if (script.includes("autocomplete: attr(")) return null;
      if (script.includes("Ada")) page.onWritten();
      return { ok: true, valueBefore: "", valueAfter: "Ada", label: "Name", elementType: "input" };
    },
    executeJavaScriptInIsolatedWorld: async () => null,
  };
  const tab = { id: "tab", view: { webContents }, getState: () => ({ url: "https://hr.example/apply" }) };
  const { operator, review } = createPageOperation(
    { tabs: { activeTab: () => tab, allTabs: () => [tab], tab: () => tab, select: () => undefined }, focus: () => undefined, window: undefined } as never,
    { locale: "zh-CN", theme: "light" } as never,
    { emitFillProgress: (records: Array<{ label: string }>, reviewing: boolean) => { progress.push([records.map(({ label }) => label), reviewing]); },
      emitReviewDecision() {}, emitReviewComplete() {}, emitCaptchaDetected() {} } as never,
    { onReviewed: () => undefined },
  );
  return { operator, review, progress, page };
}

test("what the assistant fills in is reported while it is filled in, and gone with the permission", async () => {
  const { operator, review, progress } = setup();
  operator.grantWriteAccess("approved");
  await operator.fillField("name", "Ada");
  await operator.fillField("phone", "1");
  assert.deepEqual(progress, [[["Name"], false], [["Name", "Name"], false]]);
  operator.revokeWriteAccess("browser-closed");
  assert.deepEqual(progress.at(-1), [[], false]);
  review.dispose();
});

test("while this computer fills by itself the chat does not say that the filling has stopped", async () => {
  const { operator, review, progress } = setup();
  assert.equal(operator.fillConsent.redeem(operator.fillConsent.offer()!, LOCAL_FILL), true);
  await operator.fillField("name", "Ada");
  assert.deepEqual(progress, []);
  operator.fillConsent.runEnded(LOCAL_FILL, false, undefined, "quiet");
  assert.equal(operator.fillConsent.redeem(operator.fillConsent.offerNext()!, "chat"), true);
  await operator.fillField("phone", "1");
  assert.deepEqual(progress, [[["Name", "Name"], false]], "the assistant that goes on shows both");
  review.dispose();
});

test("a text that was on its way when the browser was closed leaves nothing to check behind", async () => {
  const { operator, review, progress, page } = setup();
  operator.grantWriteAccess("approved");
  page.onWritten = () => { page.closed = true; operator.revokeWriteAccess("browser-closed"); };
  await assert.rejects(operator.fillField("name", "Ada"));
  assert.deepEqual(progress, [[[], false]]);
  assert.deepEqual(operator.getFillLog(), []);
  review.dispose();
});
