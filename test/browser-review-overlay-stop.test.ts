import assert from "node:assert/strict";
import test from "node:test";

import type { WebContents } from "electron";

import type { BrowserFieldWriteRecord, ReviewOutcome } from "../src/browser/types.js";
import type { BrowserPageOperatorImpl } from "../src/desktop/main/browser/browser-page-operator.js";
import { BrowserReviewOrchestrator } from "../src/desktop/main/browser/browser-review-orchestrator.js";

// The chat-side fill card stays on "请在浏览器 Overlay 上逐项审核" (and hides its abort
// button) until the host reports `fillProgress([], false)`. Every way an active review
// overlay can end must therefore report it, not only the user's own decision.

const records: BrowserFieldWriteRecord[] = [{
  fillId: "fill-name", elementType: "input", label: "Name",
  valueBefore: "", valueAfter: "Alice", writtenAt: "2026-12-10T00:00:00.000Z",
}];
const ABORTED: ReviewOutcome = { action: "mixed", acceptedCount: 0, rejectedCount: 0 };

function harness(poll: () => unknown = () => ({ decisions: {}, globalAction: null })) {
  const progress: Array<{ count: number; reviewing: boolean }> = [];
  const outcomes: ReviewOutcome[] = [];
  let exits = 0;
  let destroyed = false;
  let polls = 0;
  let removeSettles = true;
  const contents = {
    isDestroyed: () => destroyed,
    insertCSS: async () => "css-key",
    removeInsertedCSS: async () => undefined,
    executeJavaScriptInIsolatedWorld: async (_world: number, sources: Array<{ code: string }>) => {
      const code = sources[0]!.code;
      if (code.includes("const RECORDS =")) return { ok: true, injectedCount: 1 };
      if (code.includes("typeof state.cleanup")) {
        return removeSettles ? { ok: true } : new Promise(() => undefined);
      }
      polls += 1;
      return poll();
    },
  } as unknown as WebContents;
  const operator = {
    exitReview: () => { exits += 1; },
    getFillLog: () => records,
    enterReview: () => undefined,
  } as unknown as BrowserPageOperatorImpl;
  const review = new BrowserReviewOrchestrator({
    operator,
    activeWebContents: () => contents,
    presentation: () => ({ locale: "zh-CN", theme: "light" }),
    emitFillProgress: (list, reviewing) => progress.push({ count: list.length, reviewing }),
    emitReviewDecision: () => undefined,
    emitReviewComplete: (outcome) => outcomes.push(outcome),
    emitCaptchaDetected: () => undefined,
  });
  return {
    review, progress, outcomes,
    get exits() { return exits; },
    get polls() { return polls; },
    destroy: () => { destroyed = true; },
    hangRemoval: () => { removeSettles = false; },
  };
}

test("revoking access mid-review clears the fill card and reports an outcome", async () => {
  const h = harness();
  await h.review.startReview(records);
  await waitFor(() => h.polls > 0);
  // A tab that is closing never answers the removal script; the card must not wait for it.
  h.hangRemoval();
  h.review.stopOverlay();
  assert.deepEqual(h.progress, [{ count: 1, reviewing: true }, { count: 0, reviewing: false }]);
  assert.deepEqual(h.outcomes, [ABORTED]);
  assert.equal(h.exits, 1);
  h.review.stopOverlay();
  h.review.dispose();
  assert.equal(h.outcomes.length, 1, "a stopped overlay reports only once");
});

test("a review tab destroyed mid-review clears the fill card on the next poll", async () => {
  const h = harness();
  await h.review.startReview(records);
  await waitFor(() => h.polls > 0);
  h.destroy();
  await waitFor(() => h.outcomes.length > 0);
  assert.deepEqual(h.progress.at(-1), { count: 0, reviewing: false });
  assert.deepEqual(h.outcomes, [ABORTED]);
  assert.equal(h.exits, 1);
  h.review.dispose();
  await new Promise((resolve) => setTimeout(resolve, 350));
  assert.equal(h.outcomes.length, 1);
});

test("host cleanup during a review clears the fill card", async () => {
  const h = harness();
  await h.review.startReview(records);
  h.review.dispose();
  assert.deepEqual(h.progress.at(-1), { count: 0, reviewing: false });
  assert.deepEqual(h.outcomes, [ABORTED]);
  assert.equal(h.exits, 1);
});

test("a finished review reports its own outcome once and a later stop adds nothing", async () => {
  const h = harness(() => ({ decisions: { "fill-name": "accepted" }, globalAction: "accept_all" }));
  await h.review.startReview(records);
  await waitFor(() => h.outcomes.length > 0);
  h.review.stopOverlay();
  h.review.dispose();
  assert.deepEqual(h.outcomes, [{ action: "accepted", acceptedCount: 1, rejectedCount: 0 }]);
  assert.deepEqual(h.progress, [{ count: 1, reviewing: true }, { count: 0, reviewing: false }]);
  assert.equal(h.exits, 1);
});

test("stopping without an active review reports nothing", () => {
  const h = harness();
  h.review.stopOverlay();
  h.review.dispose();
  assert.deepEqual(h.progress, []);
  assert.deepEqual(h.outcomes, []);
  assert.equal(h.exits, 0);
});

async function waitFor(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + 2_000;
  while (!predicate()) {
    if (Date.now() > deadline) assert.fail("timed out waiting for the review overlay");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
