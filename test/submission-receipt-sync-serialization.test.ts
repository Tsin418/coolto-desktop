import assert from "node:assert/strict";
import test from "node:test";

import { createSubmissionFixture } from "./support/application-submission-fixture.js";

async function confirmedUnsyncedReceipt() {
  const value = await createSubmissionFixture({ trackerDelayMs: 5 });
  const { receipt } = await value.clickedByOlderVersion("confirmed");
  return { value, receipt: receipt! };
}

test("two overlapping Tracker syncs of one receipt create one Application", async () => {
  const { value, receipt } = await confirmedUnsyncedReceipt();
  const results = await Promise.all([
    value.submissions.syncReceipt(receipt.id),
    value.submissions.syncReceipt(receipt.id),
  ]);
  assert.equal(value.applications.length, 1);
  assert.deepEqual(results.map((item) => item.applicationId), ["application-1", "application-1"]);
});

test("overlapping syncs from separate service instances still create one Application", async () => {
  const { value, receipt } = await confirmedUnsyncedReceipt();
  const results = await Promise.allSettled([
    value.createService().syncReceipt(receipt.id),
    value.createService().syncReceipt(receipt.id),
    value.submissions.syncReceipt(receipt.id),
  ]);
  assert.equal(value.applications.length, 1);
  assert.ok(results.every((result) => result.status === "fulfilled"));
});

test("a receipt confirmation overlapping a model sync creates one Application", async () => {
  const value = await createSubmissionFixture({ trackerDelayMs: 5 });
  const { intent, receipt } = await value.handOver();
  await value.harness.submissions.confirmReceipt(receipt.id, new Date().toISOString());
  await Promise.allSettled([
    value.submissions.confirmReceipt(receipt.id, intent.taskId),
    value.submissions.syncReceipt(receipt.id),
  ]);
  assert.equal(value.applications.length, 1);
  const [stored] = await value.harness.submissions.list(intent.taskId);
  assert.equal(stored?.applicationId, "application-1");
});
