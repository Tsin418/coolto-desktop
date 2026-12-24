import assert from "node:assert/strict";
import test from "node:test";

import type { WebContents } from "electron";

import type { BrowserFieldWriteRecord, ReviewOutcome } from "../src/browser/types.js";
import type { BrowserPageOperatorImpl } from "../src/desktop/main/browser/browser-page-operator.js";
import { BrowserReviewOrchestrator } from "../src/desktop/main/browser/browser-review-orchestrator.js";

const RECORDS: BrowserFieldWriteRecord[] = [{
  fillId: "name", elementType: "input", label: "Name", valueBefore: "", valueAfter: "Alice", writtenAt: "2026-12-10T00:00:00.000Z",
}];

function setup() {
  const reviewed: ReviewOutcome[] = [];
  const completed: ReviewOutcome[] = [];
  const contents = {
    isDestroyed: () => false, insertCSS: async () => "css", removeInsertedCSS: async () => undefined,
    executeJavaScriptInIsolatedWorld: async (_world: number, [source]: Array<{ code: string }>) =>
      source!.code.includes("const RECORDS =") ? { ok: true, injectedCount: 1 }
        : source!.code.includes("typeof state.cleanup") ? { ok: true } : { decisions: { name: "accepted" }, globalAction: "accept_all" },
  } as unknown as WebContents;
  const operator = {
    exitReview: () => undefined, getFillLog: () => RECORDS, grantedTabId: () => "tab",
    enterReview: () => { void review.startReview(RECORDS); },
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
  return { review, operator, reviewed, finished };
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
