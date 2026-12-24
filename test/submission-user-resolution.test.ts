import assert from "node:assert/strict";
import test from "node:test";

import { createSubmissionApprovalDraft } from "../src/agent-task/submission-approval.js";
import { createSubmissionApprovalExecutor } from
  "../src/agent-task/submission-approval-executor.js";
import { SubmissionUserResolution } from
  "../src/desktop/main/agent-task/submission-user-resolution.js";
import { ApplicationProposalService } from
  "../src/desktop/main/application-library/application-proposal-service.js";
import { ApplicationSyncStore } from
  "../src/desktop/main/application-library/application-sync-store.js";
import type { ApplicationRecord } from "../src/tracker/types.js";
import { deleteAsset, noop, openStore, putAsset } from "./support/tracker-real-store.js";
import {
  createSubmissionFixture,
  PREPARE_INPUT,
} from "./support/application-submission-fixture.js";

/** An older version clicked submit, the page never showed a success text, then the task ended. */
async function heldSubmission(options: Parameters<typeof createSubmissionFixture>[0] = {}) {
  const value = await createSubmissionFixture(options);
  const { intent, receipt: held } = await value.clickedByOlderVersion("pending");
  const receipt = held!;
  const cleaned: string[] = [];
  const resolution = new SubmissionUserResolution(
    value.harness, value.proposals, value.records, async (taskId) => { cleaned.push(taskId); },
  );
  return { ...value, intent, receipt, resolution, cleaned };
}

async function restartTask(value: Awaited<ReturnType<typeof heldSubmission>>) {
  await value.harness.tasks.setHostStatus(value.task.id, "paused");
  await value.harness.tasks.startRun({ taskId: value.task.id, wakeCause: "user" });
}

test("a held submission stays listed after its task ended", async () => {
  const value = await heldSubmission();
  await value.harness.tasks.setHostStatus(value.task.id, "failed");
  const [open, ...rest] = await value.resolution.list();
  assert.equal(rest.length, 0);
  assert.deepEqual(
    [open?.id, open?.company, open?.role, open?.resumeTitle, open?.state],
    [value.intent.id, "Acme", "Backend Engineer", "Resume", "site_unclear"],
  );
  assert.equal(JSON.stringify(open).includes("a".repeat(64)), false, "no hashes for the page");
});

test("标记为未投递 closes the submission and frees the job for a newly confirmed attempt", async () => {
  const value = await heldSubmission();
  await assert.rejects(value.submissions.prepare(PREPARE_INPUT), /还没核对/u);
  await value.harness.tasks.setHostStatus(value.task.id, "canceled").catch(() => undefined);
  await value.resolution.resolve(value.intent.id, "not_submitted");

  assert.deepEqual(await value.resolution.list(), []);
  assert.equal(value.applications.length, 0, "nothing is written to the tracker");
  const closed = await value.harness.submissions.getReceipt(value.receipt.id);
  assert.equal(closed.status, "failed");
  assert.equal(typeof closed.closedByUserAt, "string");
});

test("the freed job needs its own final confirmation", async () => {
  const value = await heldSubmission();
  await value.resolution.resolve(value.intent.id, "not_submitted");
  await restartTask(value);
  const second = await value.submissions.prepare(PREPARE_INPUT);
  assert.notEqual(second.id, value.intent.id);
  assert.equal(second.confirmedByUserAt, null);
  assert.deepEqual(await value.resolution.list(), [], "it waits for its own card");
});

test("已投递 writes one application with the submission time and closes the entry", async () => {
  const value = await heldSubmission();
  await value.harness.tasks.setHostStatus(value.task.id, "failed");
  const startedAt = (await value.harness.submissions.getIntent(value.intent.id)).startedAt!;
  await new Promise((resolve) => setTimeout(resolve, 5));
  const [first, second] = await Promise.all([
    value.resolution.resolve(value.intent.id, "submitted"),
    value.resolution.resolve(value.intent.id, "submitted"),
  ]);
  assert.equal(first.applicationId, "application-1");
  assert.equal(second.applicationId, "application-1");
  assert.equal(value.applications.length, 1);
  assert.equal(value.createInputs.at(-1)?.appliedAt, startedAt);
  assert.deepEqual(await value.resolution.list(), []);
  assert.equal((await value.harness.submissions.findByApplication("application-1"))?.id, value.receipt.id);
});

test("已投递 links the record the user already added by hand instead of failing", async () => {
  const value = await heldSubmission();
  value.applications.push({
    id: "manual-1", jdId: "jd-1", resumeId: "resume-1", createdAt: new Date().toISOString(),
  } as ApplicationRecord);
  const result = await value.resolution.resolve(value.intent.id, "submitted");
  assert.equal(result.applicationId, "manual-1");
  assert.equal(value.applications.length, 1);
});

test("已投递 links a record added by hand without naming the resume", async () => {
  const value = await heldSubmission();
  const createdAt = new Date().toISOString();
  value.applications.push(
    { id: "other-resume", jdId: "jd-1", resumeId: "resume-2", createdAt } as ApplicationRecord,
    { id: "manual-1", jdId: "jd-1", resumeId: null, createdAt } as ApplicationRecord,
  );
  assert.equal((await value.resolution.resolve(value.intent.id, "submitted")).applicationId, "manual-1");
  assert.equal(value.applications.length, 2);
});

test("a failed tracker write keeps the entry, so the user can try again", async () => {
  const value = await heldSubmission({ trackerWriteFailures: 1 });
  await assert.rejects(value.resolution.resolve(value.intent.id, "submitted"), /Tracker 写入失败/u);
  assert.equal((await value.resolution.list()).length, 1);
  assert.equal((await value.resolution.resolve(value.intent.id, "submitted")).applicationId, "application-1");
});

test("a recorded submission cannot be marked as not submitted", async () => {
  const value = await heldSubmission();
  await value.resolution.resolve(value.intent.id, "submitted");
  await assert.rejects(value.resolution.resolve(value.intent.id, "not_submitted"), /「投递与面试」/u);
  assert.equal(value.applications.length, 1);
});

test("a click that left no receipt is held only after its run ended", async () => {
  const value = await createSubmissionFixture();
  const { task } = value;
  const { intent } = await value.clickedByOlderVersion();
  const resolution = new SubmissionUserResolution(
    value.harness, value.proposals, value.records, async () => undefined,
  );
  assert.deepEqual(await resolution.list(), [], "the app is still waiting for the site");
  await assert.rejects(resolution.resolve(intent.id, "not_submitted"), /正在提交/u);

  await value.harness.tasks.recoverInterruptedRuns();
  assert.equal((await resolution.list())[0]?.id, intent.id);
  await resolution.resolve(intent.id, "not_submitted");
  assert.deepEqual(await resolution.list(), []);
  await value.harness.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  assert.ok((await value.submissions.prepare(PREPARE_INPUT)).id);
});

test("accepting the card hands the click to the user, also on a card of an older version", async () => {
  const value = await createSubmissionFixture();
  const intent = await value.submissions.prepare(PREPARE_INPUT);
  assert.equal(intent.submitBy, "user");
  const card = createSubmissionApprovalDraft(intent);
  assert.match(card.description, /由你自己点/u);
  assert.doesNotMatch(JSON.stringify(card), /冻结|Agent 才能点击/u);
  await value.repository.update((state) => {
    delete state.submissionIntents.find((item) => item.id === intent.id)!.submitBy;
  });

  const result = await createSubmissionApprovalExecutor(value.submissions)
    .execute({ payload: { intentId: intent.id } } as never);
  assert.match(result.summary, /自己点提交/u);

  const resolution = new SubmissionUserResolution(
    value.harness, value.proposals, value.records, async () => undefined,
  );
  assert.equal((await resolution.list())[0]?.state, "user_submits");
  await assert.rejects(value.submissions.prepare(PREPARE_INPUT), /还没核对/u);
  assert.equal((await resolution.resolve(intent.id, "submitted")).applicationId, "application-1");
});

test("the record keeps the resume version that was sent, even after a later edit", async () => {
  const store = await openStore();
  try {
    const sent = "a".repeat(64);
    putAsset(store, "job_description", "jd-1", { title: "JD" });
    putAsset(store, "resume", "resume-1", { title: "Resume", contentHash: sent, status: "active" });
    const records = new ApplicationSyncStore(store, noop);
    const proposals = new ApplicationProposalService(store, records);
    const value = await heldSubmission();
    putAsset(store, "resume", "resume-1", {
      title: "Resume v2", contentHash: "b".repeat(64), status: "active",
    });
    const resolution = new SubmissionUserResolution(
      value.harness, proposals, records, async () => undefined,
    );
    const { applicationId } = await resolution.resolve(value.intent.id, "submitted");
    const record = await records.getApplication(applicationId!);
    assert.equal(record.resumeContentHashSnapshot, sent);
  } finally { store.close(); }
});

test("a real submission is recorded even when its job and resume were deleted meanwhile", async () => {
  const store = await openStore();
  try {
    const sent = "a".repeat(64);
    putAsset(store, "job_description", "jd-1", { title: "JD" });
    putAsset(store, "resume", "resume-1", { title: "Resume", contentHash: sent, status: "active" });
    const records = new ApplicationSyncStore(store, noop);
    const value = await heldSubmission();
    deleteAsset(store, "job_description", "jd-1");
    deleteAsset(store, "resume", "resume-1");
    const resolution = new SubmissionUserResolution(
      value.harness, new ApplicationProposalService(store, records), records, async () => undefined,
    );
    const { applicationId } = await resolution.resolve(value.intent.id, "submitted");
    const record = await records.getApplication(applicationId!);
    assert.deepEqual(
      [record.companyName, record.roleName, record.jdTitleSnapshot, record.resumeTitleSnapshot, record.resumeContentHashSnapshot],
      ["Acme", "Backend Engineer", "Backend Engineer", "Resume", sent],
    );
    assert.deepEqual(await resolution.list(), []);
  } finally { store.close(); }
});
