import assert from "node:assert/strict";
import test from "node:test";

import "./support/browser-electron-stub.js";

const { BrowserPageOperatorImpl } = await import("../src/desktop/main/browser/browser-page-operator.js");
const { BrowserWriteAccessGate } = await import("../src/desktop/main/browser/browser-write-access-gate.js");

// Managed tasks re-grant page access before every browser tool call. A re-grant must not end
// an overlay review that is still waiting for the user, or the next write slips past review.
function harness() {
  const gate = new BrowserWriteAccessGate();
  const active = { tabId: "tab-1", origin: "https://boss-zhipin.test", webContents: {} };
  const operator = new BrowserPageOperatorImpl(
    gate, { resolve: () => active as never }, { start: async () => undefined },
    { onGranted() {}, onRevoked() {} }, { pick: async () => [] },
  );
  return { gate, operator };
}

test("re-granting during an overlay review keeps new writes blocked", () => {
  const { gate, operator } = harness();
  operator.grantWriteAccess("DelegationGrant g-1");
  gate.setReviewing(true);
  operator.grantWriteAccess("DelegationGrant g-1");
  assert.equal(operator.isReviewing(), true);
  const check = operator.checkWriteAccess();
  assert.equal(check.ok, false);
  if (!check.ok) assert.match(check.message, /审核/u);
});

test("finishing the review re-opens writes for the still-granted tab", () => {
  const { gate, operator } = harness();
  operator.grantWriteAccess("DelegationGrant g-1");
  gate.setReviewing(true);
  operator.grantWriteAccess("DelegationGrant g-1");
  operator.exitReview();
  assert.equal(operator.isReviewing(), false);
  assert.equal(operator.checkWriteAccess().ok, true);
});

test("revoking access still ends the review state", () => {
  const { gate } = harness();
  gate.grant("confirmed", "tab-1", "https://jobs.example");
  gate.setReviewing(true);
  gate.revoke("user");
  assert.equal(gate.isReviewing(), false);
  gate.grant("confirmed again", "tab-1", "https://jobs.example");
  assert.equal(gate.check("tab-1", "https://jobs.example").ok, true);
});
