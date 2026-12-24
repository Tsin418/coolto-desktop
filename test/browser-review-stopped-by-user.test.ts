import assert from "node:assert/strict";
import test from "node:test";

import type { WebContents } from "electron";

import type { BrowserFieldWriteRecord, OpenField, ReviewOutcome } from "../src/browser/types.js";
import type { BrowserPageOperatorImpl } from "../src/desktop/main/browser/browser-page-operator.js";
import { BrowserReviewOrchestrator } from "../src/desktop/main/browser/browser-review-orchestrator.js";

const RECORDS: BrowserFieldWriteRecord[] = [{
  fillId: "name", elementType: "input", label: "Name", valueBefore: "", valueAfter: "Alice", writtenAt: "2026-12-10T00:00:00.000Z",
}];

function setup(readOpenFields: () => Promise<OpenField[]> = async () => []) {
  let reviewing = false;
  const listed: Array<readonly OpenField[]> = [];
  const reviewed: ReviewOutcome[] = [];
  const completed: ReviewOutcome[] = [];
  const contents = {
    isDestroyed: () => false, insertCSS: async () => "css", removeInsertedCSS: async () => undefined,
    executeJavaScriptInIsolatedWorld: async (_world: number, [source]: Array<{ code: string }>) =>
      source!.code.includes("const RECORDS =") ? { ok: true, injectedCount: 1 }
        : source!.code.includes("typeof state.cleanup") ? { ok: true } : { decisions: { name: "accepted" }, globalAction: "accept_all" },
  } as unknown as WebContents;
  const operator = {
    exitReview: () => { reviewing = false; }, getFillLog: () => RECORDS, grantedTabId: () => "tab",
    isReviewing: () => reviewing, readOpenFields,
    enterReview: (open: Promise<readonly OpenField[]> | readonly OpenField[] = []) => {
      assert.equal(reviewing, false, "one review at a time");
      reviewing = true;
      void Promise.resolve(open).then((fields) => { listed.push(fields); return review.startReview(RECORDS, fields); });
    },
  } as unknown as BrowserPageOperatorImpl;
  const review: BrowserReviewOrchestrator = new BrowserReviewOrchestrator({
    operator, activeWebContents: () => contents, presentation: () => ({ locale: "zh-CN", theme: "light" }),
    emitFillProgress: () => undefined, emitReviewDecision: () => undefined, emitCaptchaDetected: () => undefined,
    emitReviewComplete: (outcome) => completed.push(outcome), onReviewed: (outcome) => reviewed.push(outcome),
  });
  const finished = async (count: number) => {
    const deadline = Date.now() + 2_000;
    while (completed.length < count) {
      if (Date.now() > deadline) assert.fail("the review did not end");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };
  return { review, operator, reviewed, finished, listed };
}

test("the next page is not filled after the user stopped the filling, and is again after the next review", async () => {
  const { review, operator, reviewed, finished } = setup();
  review.abortFill();
  await finished(1);
  assert.equal(reviewed.length, 0, "what was written is checked, and that is all");
  operator.enterReview();
  await finished(2);
  assert.deepEqual(reviewed, [{ action: "accepted", acceptedCount: 1, rejectedCount: 0 }]);
  review.dispose();
});

test("stopping in the middle also lists the questions that are still open, and a page that cannot be read stops nothing", async () => {
  const open: OpenField = { fillId: "phone", label: "手机", personal: false };
  const { review, finished, listed } = setup(async () => [open]);
  review.abortFill();
  review.abortFill();
  await finished(1);
  assert.deepEqual(listed, [[open]], "pressed twice, reviewed once");
  review.dispose();
  const broken = setup(async () => { throw new Error("the page is gone"); });
  broken.review.abortFill();
  await broken.finished(1);
  assert.deepEqual(broken.listed, [[]]);
  broken.review.dispose();
});
