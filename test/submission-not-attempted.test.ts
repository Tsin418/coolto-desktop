import assert from "node:assert/strict";
import test from "node:test";

import "./support/browser-electron-stub.js";
import { SubmissionNotAttemptedError } from "../src/browser/submission-not-attempted.js";
import type { BrowserAgentController } from "../src/browser/agent-control-types.js";
import { createSubmissionFixture, PREPARE_INPUT } from "./support/application-submission-fixture.js";

const { BrowserAgentControllerImpl } = await import("../src/desktop/main/browser/browser-agent-controller.js");

/** Submits once with the page reacting to the final click as `click` says. */
async function submitWith(click: () => Promise<void>) {
  const value = await createSubmissionFixture();
  const browser = Reflect.get(value.submissions, "browser") as BrowserAgentController;
  const original = browser.submitElement;
  browser.submitElement = click;
  const intent = await value.submissions.prepare(PREPARE_INPUT);
  await value.submissions.confirm(intent.id);
  const submit = (intentId: string) => value.submissions.submit({
    intentId, confirmationKind: "text", confirmationValue: "Application received", timeoutMs: 100,
  });
  const receipt = await submit(intent.id);
  browser.submitElement = original;
  return { ...value, intent, receipt, submit };
}

test("a submit button that was never clicked does not block the job for good", async () => {
  const value = await submitWith(async () => { throw new SubmissionNotAttemptedError("element_disabled"); });
  assert.equal(value.receipt.status, "failed");
  assert.equal(value.receipt.applicationId, null);
  const [action] = await value.harness.ledger.listReceipts(value.intent.taskId);
  assert.equal(action?.status, "failed");
  assert.equal(action?.errorCode, "submission_not_attempted");

  // A new attempt still needs its own confirmation by the user.
  const second = await value.submissions.prepare(PREPARE_INPUT);
  await assert.rejects(value.submit(second.id), /尚未获得用户最终确认/u);
  await value.submissions.confirm(second.id);
  assert.equal((await value.submit(second.id)).status, "confirmed");
  assert.equal(value.submitCalls.length, 1);
  assert.equal(value.applications.length, 1);
});

test("a submission that never happened cannot be confirmed into the Tracker", async () => {
  const value = await submitWith(async () => { throw new SubmissionNotAttemptedError("element_not_found"); });
  await assert.rejects(value.submissions.assertReceiptAuthority(value.receipt.id), /没有点击提交/u);
  await assert.rejects(
    value.submissions.confirmReceipt(value.receipt.id, value.intent.taskId), /没有点击提交/u,
  );
  assert.equal(value.applications.length, 0);
});

test("any other failure around the click stays uncertain and keeps blocking a second submit", async () => {
  const value = await submitWith(async () => { throw new Error("页面脚本执行超时"); });
  assert.equal(value.receipt.status, "pending");
  await assert.rejects(value.submissions.prepare(PREPARE_INPUT), /拒绝再次提交/u);
});

function controller(input: { hint?: unknown; click?: () => unknown; access?: () => void }) {
  const contents = {
    isDestroyed: () => false,
    executeJavaScript: async (script: string) => {
      if (script.includes("inForm:")) return input.hint;
      if (script.includes("target.click()")) return input.click!();
      return false;
    },
  };
  return new BrowserAgentControllerImpl({
    tabs: () => undefined,
    activeContext: () => ({ tabId: "tab-1", origin: "https://jobs.example", webContents: contents }) as never,
    requireControlAccess: input.access ?? (() => undefined),
    readPage: async () => { throw new Error("unused"); },
  });
}
const SUBMIT_HINT = {
  tagName: "BUTTON", type: "submit", typeAttribute: "submit", text: "Submit application", inForm: true,
};

test("the browser reports 'not attempted' only when the click cannot have happened", async () => {
  const certain = [
    controller({ access: () => { throw new Error("写权限尚未授予"); } }),
    controller({ hint: null }),
    controller({ hint: { ...SUBMIT_HINT, type: "button", typeAttribute: "button", text: "Cancel", inForm: false } }),
    controller({ hint: SUBMIT_HINT, click: () => ({ ok: false, reason: "element_disabled", clicked: false }) }),
  ];
  for (const browser of certain) {
    await assert.rejects(browser.submitElement("submit-1"), SubmissionNotAttemptedError);
  }
  const uncertain = [
    controller({ hint: SUBMIT_HINT, click: () => ({ ok: false, reason: "element_disabled" }) }),
    controller({ hint: SUBMIT_HINT, click: () => { throw new Error("Script failed to execute"); } }),
  ];
  for (const browser of uncertain) {
    await assert.rejects(browser.submitElement("submit-1"), (error: Error) =>
      !(error instanceof SubmissionNotAttemptedError));
  }
});
