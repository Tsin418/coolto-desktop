import assert from "node:assert/strict";
import test from "node:test";

import { createSubmissionApprovalDraft } from "../src/agent-task/submission-approval.js";
import { createSubmissionApprovalExecutor } from
  "../src/agent-task/submission-approval-executor.js";
import { ApplicationSubmissionService } from
  "../src/desktop/main/agent-task/application-submission-service.js";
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

/** A click went out, the page never showed the expected success text, then the task ended. */
async function heldSubmission(options: Parameters<typeof createSubmissionFixture>[0] = {}) {
  const value = await createSubmissionFixture({ waitFails: true, ...options });
  const intent = await value.submissions.prepare(PREPARE_INPUT);
  await value.submissions.confirm(intent.id);
  const receipt = await value.submissions.submit({
    intentId: intent.id, confirmationKind: "text", confirmationValue: "received",
  });
  assert.equal(receipt.status, "pending");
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
  await assert.rejects(value.submissions.prepare(PREPARE_INPUT), /待核验/u);
  await value.harness.tasks.setHostStatus(value.task.id, "canceled").catch(() => undefined);
  await value.resolution.resolve(value.intent.id, "not_submitted");

  assert.deepEqual(await value.resolution.list(), []);
  assert.equal(value.applications.length, 0, "nothing is written to the tracker");
  const closed = await value.harness.submissions.getReceipt(value.receipt.id);
  assert.equal(closed.status, "failed");
  assert.equal(typeof closed.closedByUserAt, "string");
});

test("the freed job needs its own final confirmation before the next click", async () => {
  const value = await heldSubmission();
  await value.resolution.resolve(value.intent.id, "not_submitted");
  await restartTask(value);
  const second = await value.submissions.prepare(PREPARE_INPUT);
  assert.notEqual(second.id, value.intent.id);
  await assert.rejects(value.submissions.submit({
    intentId: second.id, confirmationKind: "text", confirmationValue: "received",
  }), /尚未获得用户最终确认/u);
  assert.equal(value.submitCalls.length, 1, "closing a submission never clicks the site");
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
  await assert.rejects(value.resolution.resolve(value.intent.id, "not_submitted"), /投递追踪/u);
  assert.equal(value.applications.length, 1);
});

test("a click that left no receipt is held only after its run ended", async () => {
  const value = await createSubmissionFixture();
  const intent = await value.submissions.prepare(PREPARE_INPUT);
  await value.submissions.confirm(intent.id);
  const active = await value.harness.grants.getActive(value.task.id);
  const task = await value.harness.tasks.get(value.task.id);
  const token = await value.harness.ledger.issue({
    ownerId: "owner", taskId: task.id, runId: task.activeRunId!, toolName: "browser_submit",
    requestHash: "crashed", grantHash: active.grant!.contentHash,
    targetOrigin: "https://jobs.example", tabId: "tab-1", observationHash: null,
    expiresAt: new Date(Date.now() + 30_000).toISOString(),
  });
  await value.harness.submissions.authorizeIntent({
    intentId: intent.id, runId: task.activeRunId!, actionTokenId: token.id, expiresAt: token.expiresAt,
  });
  await value.harness.submissions.claimIntent(intent.id, new Date().toISOString());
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

test("where the host may not click submit, accepting the card hands the click to the user", async () => {
  const value = await createSubmissionFixture({ hostMaySubmit: false });
  const intent = await value.submissions.prepare(PREPARE_INPUT);
  assert.equal(intent.submitBy, "user");
  const card = createSubmissionApprovalDraft(intent);
  assert.match(card.description, /由你自己点/u);
  assert.doesNotMatch(JSON.stringify(card), /Agent 才能点击/u);

  const result = await createSubmissionApprovalExecutor(value.submissions)
    .execute({ payload: { intentId: intent.id } } as never);
  assert.match(result.summary, /自己点提交/u);
  assert.equal(value.submitCalls.length, 0);

  const resolution = new SubmissionUserResolution(
    value.harness, value.proposals, value.records, async () => undefined,
  );
  assert.equal((await resolution.list())[0]?.state, "user_submits");
  await assert.rejects(value.submissions.prepare(PREPARE_INPUT), /待核验/u);
  // A stray browser_submit must read the held receipt, never click.
  const receipt = await value.submissions.submit({
    intentId: intent.id, confirmationKind: "text", confirmationValue: "received",
  });
  assert.equal(receipt.status, "pending");
  assert.equal(value.submitCalls.length, 0);
  assert.equal((await resolution.resolve(intent.id, "submitted")).applicationId, "application-1");
});

test("by default a real site is one where the user submits", async () => {
  const value = await createSubmissionFixture();
  const service = new ApplicationSubmissionService(
    "conversation", value.harness, value.browser, value.jds, value.resumes, value.proposals,
    { cleanupTask: async () => undefined } as never,
  );
  assert.equal((await service.prepare(PREPARE_INPUT)).submitBy, "user");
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
