import assert from "node:assert/strict";
import test from "node:test";

import "./support/browser-electron-stub.js";
import type { BrowserFieldWriteRecord } from "../src/browser/types.js";

const { BrowserPageOperatorImpl } = await import("../src/desktop/main/browser/browser-page-operator.js");
const { BrowserWriteAccessGate } = await import("../src/desktop/main/browser/browser-write-access-gate.js");

function harness() {
  const contents = {
    isDestroyed: () => false,
    executeJavaScript: async (script: string) => {
      if (script.includes("autocomplete: attr(")) return null;
      return { ok: true, valueBefore: "", valueAfter: "x", label: "Name", elementType: "input" };
    },
  };
  let active = { tabId: "tab-a", origin: "https://a.example", webContents: contents };
  const reviews: BrowserFieldWriteRecord[][] = [];
  const operator = new BrowserPageOperatorImpl(
    new BrowserWriteAccessGate(), { resolve: () => active as never },
    { start: async (records) => { reviews.push(records); } },
    { onGranted() {}, onRevoked() {} }, { pick: async () => [] },
  );
  return {
    operator, reviews,
    use(tabId: string, origin: string) {
      active = { tabId, origin, webContents: contents };
      operator.grantWriteAccess("approved for this tab");
    },
  };
}
const ids = (records: BrowserFieldWriteRecord[]) => records.map((record) => record.fillId);

test("a review lists only the fields written on the tab it opens on", async () => {
  const h = harness();
  h.use("tab-a", "https://a.example");
  await h.operator.fillField("a-name", "Ada");
  h.use("tab-b", "https://b.example");
  await h.operator.fillField("b-name", "Ada");
  h.operator.enterReview();
  assert.deepEqual(h.reviews.map(ids), [["b-name"]]);
  h.operator.exitReview();
  assert.deepEqual(h.operator.getFillLog(), []);

  // The other tab's writes still wait for their own review.
  h.use("tab-a", "https://a.example");
  h.operator.enterReview();
  assert.deepEqual(h.reviews.map(ids), [["b-name"], ["a-name"]]);
});

test("a tab without its own writes has nothing to review", async () => {
  const h = harness();
  h.use("tab-a", "https://a.example");
  await h.operator.fillField("a-name", "Ada");
  h.use("tab-b", "https://b.example");
  assert.throws(() => h.operator.enterReview(), /fillLog/u);
  assert.equal(h.operator.isReviewing(), false);
});
