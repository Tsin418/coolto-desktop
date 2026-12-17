import assert from "node:assert/strict";
import test from "node:test";

import {
  createSubmissionFixture,
  PREPARE_INPUT,
} from "./support/application-submission-fixture.js";

const UNRESOLVED = /sync_submission_receipt[\s\S]*confirm_submission_receipt/u;

test("a pending receipt refuses a second prepare for the same JD/Resume/URL", async () => {
  const value = await createSubmissionFixture({ waitFails: true });
  const first = await value.submissions.prepare(PREPARE_INPUT);
  await value.submissions.confirm(first.id);
  const receipt = await value.submissions.submit({
    intentId: first.id, confirmationKind: "text", confirmationValue: "received",
  });
  assert.equal(receipt.status, "pending");
  assert.equal(receipt.applicationId, null);

  await assert.rejects(value.submissions.prepare(PREPARE_INPUT), UNRESOLVED);
  await assert.rejects(value.submissions.prepare(PREPARE_INPUT), new RegExp(receipt.id, "u"));
  assert.equal(value.submitCalls.length, 1);
});

test("a confirmed receipt whose Tracker write failed refuses a second prepare", async () => {
  const value = await createSubmissionFixture({ trackerWriteFailures: 1 });
  const first = await value.submissions.prepare(PREPARE_INPUT);
  await value.submissions.confirm(first.id);
  const receipt = await value.submissions.submit({
    intentId: first.id, confirmationKind: "text", confirmationValue: "Application received",
  });
  assert.equal(receipt.status, "confirmed");
  assert.equal(receipt.applicationId, null);

  await assert.rejects(value.submissions.prepare(PREPARE_INPUT), UNRESOLVED);
  assert.equal(value.submitCalls.length, 1);
  assert.equal(value.applications.length, 0);

  const synced = await value.submissions.syncReceipt(receipt.id);
  assert.equal(synced.applicationId, "application-1");
  await assert.rejects(value.submissions.prepare(PREPARE_INPUT), /重复投递/u);
});

test("an intent that started without a receipt refuses a second prepare", async () => {
  const value = await createSubmissionFixture();
  const intent = await value.submissions.prepare(PREPARE_INPUT);
  await value.submissions.confirm(intent.id);
  const task = (await value.harness.tasks.findRunningByConversation("conversation"))!;
  const active = await value.harness.grants.getActive(task.id);
  const token = await value.harness.ledger.issue({
    ownerId: "owner", taskId: task.id, runId: task.activeRunId!,
    toolName: "browser_submit", requestHash: "crashed-submit",
    grantHash: active.grant!.contentHash, targetOrigin: "https://jobs.example",
    tabId: "tab-1", observationHash: null,
    expiresAt: new Date(Date.now() + 30_000).toISOString(),
  });
  await value.harness.submissions.authorizeIntent({
    intentId: intent.id, runId: task.activeRunId!,
    actionTokenId: token.id, expiresAt: token.expiresAt,
  });
  await value.harness.submissions.claimIntent(intent.id, new Date().toISOString());

  await assert.rejects(value.submissions.prepare(PREPARE_INPUT), /browser_submit/u);
  assert.equal(value.submitCalls.length, 0);
});

test("submit refuses a second confirmed intent once the first left an unresolved receipt", async () => {
  const value = await createSubmissionFixture({ waitFails: true });
  const first = await value.submissions.prepare(PREPARE_INPUT);
  const second = await value.submissions.prepare(PREPARE_INPUT);
  await value.submissions.confirm(first.id);
  await value.submissions.confirm(second.id);

  const receipt = await value.submissions.submit({
    intentId: first.id, confirmationKind: "text", confirmationValue: "received",
  });
  assert.equal(receipt.status, "pending");
  await assert.rejects(value.submissions.submit({
    intentId: second.id, confirmationKind: "text", confirmationValue: "received",
  }), UNRESOLVED);
  assert.equal(value.submitCalls.length, 1);
  assert.equal((await value.harness.submissions.getIntent(second.id)).startedAt, null);
});

test("overlapping submits of two intents for one JD/Resume click the site once", async () => {
  const value = await createSubmissionFixture({ waitFails: true });
  const first = await value.submissions.prepare(PREPARE_INPUT);
  const second = await value.submissions.prepare(PREPARE_INPUT);
  await value.submissions.confirm(first.id);
  await value.submissions.confirm(second.id);
  const results = await Promise.allSettled([first, second].map((intent) =>
    value.createService().submit({
      intentId: intent.id, confirmationKind: "text", confirmationValue: "received",
    })));
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(value.submitCalls.length, 1);
});

test("prepared but never started intents do not block a fresh prepare", async () => {
  const value = await createSubmissionFixture();
  const first = await value.submissions.prepare(PREPARE_INPUT);
  await value.submissions.reject(first.id);
  const second = await value.submissions.prepare(PREPARE_INPUT);
  assert.notEqual(second.id, first.id);
  const third = await value.submissions.prepare({
    ...PREPARE_INPUT, targetUrl: "https://jobs.example/apply?ref=other",
  });
  assert.ok(third.id);
});
