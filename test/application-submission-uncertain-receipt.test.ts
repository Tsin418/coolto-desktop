import assert from "node:assert/strict";
import test from "node:test";

import {
  createSubmissionFixture,
  PREPARE_INPUT,
} from "./support/application-submission-fixture.js";

const UNRESOLVED = /sync_submission_receipt[\s\S]*confirm_submission_receipt/u;

test("a submission that waits for the user refuses a second prepare for the same JD/Resume/URL", async () => {
  const value = await createSubmissionFixture();
  const { receipt } = await value.handOver();
  assert.equal(receipt.status, "pending");
  assert.equal(receipt.applicationId, null);

  await assert.rejects(value.submissions.prepare(PREPARE_INPUT), UNRESOLVED);
  await assert.rejects(value.submissions.prepare(PREPARE_INPUT), new RegExp(receipt.id, "u"));
});

test("a confirmed receipt without its tracker record refuses a second prepare", async () => {
  const value = await createSubmissionFixture();
  const { receipt } = await value.clickedByOlderVersion("confirmed");

  await assert.rejects(value.submissions.prepare(PREPARE_INPUT), UNRESOLVED);
  assert.equal(value.applications.length, 0);

  const synced = await value.submissions.syncReceipt(receipt!.id);
  assert.equal(synced.applicationId, "application-1");
  await assert.rejects(value.submissions.prepare(PREPARE_INPUT), /重复投递/u);
});

test("a submission an older version left half done refuses a second prepare", async () => {
  const value = await createSubmissionFixture();
  await value.clickedByOlderVersion();
  await assert.rejects(value.submissions.prepare(PREPARE_INPUT), /待核对的投递/u);
});

test("prepared but never accepted intents do not block a fresh prepare", async () => {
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
