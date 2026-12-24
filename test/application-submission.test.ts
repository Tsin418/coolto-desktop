import assert from "node:assert/strict";
import test from "node:test";

import { ManagedTaskPolicyHooks } from "../src/agent-task/managed-task-policy-hooks.js";
import { createSubmissionApprovalExecutor } from
  "../src/agent-task/submission-approval-executor.js";
import type { ApplicationSubmissionService } from
  "../src/desktop/main/agent-task/application-submission-service.js";
import { createActionApprovalManager } from "../src/actions/create-action-approvals.js";
import { ExperienceImportProposalStore } from "../src/import/proposal-store.js";
import { createApplicationSubmissionTools } from
  "../src/tools/application-submission-tools.js";
import { applyToolCapabilities } from "../src/tools/tool-capabilities.js";
import { applyExecutionPolicies } from "../src/tools/tool-execution-policies.js";
import { createSubmissionFixture as setup, PREPARE_INPUT } from
  "./support/application-submission-fixture.js";

function approvalsOf(applicationSubmissions: ApplicationSubmissionService) {
  return createActionApprovalManager({
    experienceWriter: {} as never,
    importProposalStore: new ExperienceImportProposalStore(),
    applicationSubmissions,
  });
}

test("an accepted card hands the application to the user and records nothing yet", async () => {
  const value = await setup();
  const { intent, receipt } = await value.handOver();
  assert.equal(intent.submitBy, "user");
  assert.equal(receipt.status, "pending");
  assert.equal(receipt.applicationId, null);

  const synced = await value.submissions.syncReceipt(receipt.id);
  assert.equal(synced.applicationId, null, "only the user knows whether it was submitted");
  assert.equal(value.applications.length, 0);
});

test("a retried tracker write of a confirmed receipt creates one Application", async () => {
  const value = await setup({ trackerWriteFailures: 1 });
  const { receipt } = await value.clickedByOlderVersion("confirmed");
  await assert.rejects(value.submissions.syncReceipt(receipt!.id), /Tracker 写入失败/u);
  assert.equal(value.applications.length, 0);

  assert.equal((await value.submissions.syncReceipt(receipt!.id)).applicationId, "application-1");
  assert.equal((await value.submissions.syncReceipt(receipt!.id)).id, receipt!.id);
  assert.equal(value.applications.length, 1);
});

test("a receipt links the Application that already carries it instead of creating another", async () => {
  const value = await setup({ linkedApplicationId: "durable-application" });
  const { receipt } = await value.handOver();
  await value.harness.submissions.confirmReceipt(receipt.id, new Date().toISOString());
  const replayed = await value.submissions.syncReceipt(receipt.id);
  assert.equal(replayed.applicationId, "durable-application");
  assert.equal(value.applications.length, 0);
});

test("receipt authority rejects the same owner from another conversation", async () => {
  const value = await setup();
  const { receipt } = await value.handOver();
  const other = value.createService("other-conversation");
  await assert.rejects(
    () => other.syncReceipt(receipt.id),
    /当前 AgentTask\/Conversation 不一致/u,
  );
  await assert.rejects(
    () => other.confirmReceipt(receipt.id, "other-task"),
    /当前 AgentTask\/Conversation 不一致/u,
  );
  const approvals = approvalsOf(other);
  const confirmTool = createApplicationSubmissionTools(other, approvals)
    .find((tool) => tool.name === "confirm_submission_receipt")!;
  await assert.rejects(
    () => confirmTool.execute("other-conversation", { receiptId: receipt.id }),
    /当前 AgentTask\/Conversation 不一致/u,
  );
  assert.equal(approvals.listPending().length, 0);
  assert.equal(value.applications.length, 0);
  const executor = createSubmissionApprovalExecutor(value.submissions);
  await assert.rejects(
    () => executor.execute({
      payload: { receiptId: receipt.id, taskId: "other-task" },
    } as never),
    /Approval task 不一致/u,
  );
});

test("receipt authority rejects a stale task when another same-conversation task runs", async () => {
  const value = await setup();
  const { receipt } = await value.handOver();
  const firstTask = (await value.harness.tasks.list())[0]!;
  await value.harness.tasks.setHostStatus(firstTask.id, "paused");
  const secondTask = await value.harness.tasks.create("conversation", "Second task");
  const now = Date.now();
  await value.harness.grants.create({
    ownerId: "owner", taskId: secondTask.id, taskGoalHash: secondTask.goalHash,
    allowedDomains: [], blockedDomains: [], allowedActions: ["task.lifecycle"],
    jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, submissionBudget: {},
    unattended: true, validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 60_000).toISOString(), policyVersion: "test",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  await value.harness.tasks.startRun({ taskId: secondTask.id, wakeCause: "user" });
  await assert.rejects(
    () => value.submissions.syncReceipt(receipt.id),
    /当前 AgentTask\/Conversation 不一致/u,
  );
  const approvals = approvalsOf(value.submissions);
  const confirmTool = createApplicationSubmissionTools(value.submissions, approvals)
    .find((tool) => tool.name === "confirm_submission_receipt")!;
  await assert.rejects(
    () => confirmTool.execute("stale-task", { receiptId: receipt.id }),
    /当前 AgentTask\/Conversation 不一致/u,
  );
  assert.equal(approvals.listPending().length, 0);
});

test("user confirmation of a pending receipt creates one Application idempotently", async () => {
  const value = await setup({ trackerWriteFailures: 1 });
  const { intent, receipt } = await value.handOver();
  const approvals = approvalsOf(value.submissions);
  const confirmTool = createApplicationSubmissionTools(value.submissions, approvals)
    .find((tool) => tool.name === "confirm_submission_receipt")!;
  const capability = applyToolCapabilities([confirmTool])[0]!.capability;
  assert.deepEqual(capability.requiredScopes, ["tracker.application.create"]);
  assert.equal(capability.idempotency, "receipt_reconcile");
  assert.equal(capability.requiresFreshObservation, false);
  assert.equal(capability.unattendedAllowed, true);
  const executionPolicyTool = { ...confirmTool, executionMode: "parallel" as const };
  assert.equal(
    applyExecutionPolicies([executionPolicyTool])[0]!.executionMode,
    "sequential",
  );
  const hooks = new ManagedTaskPolicyHooks({
    conversationId: "conversation", services: value.harness, browser: value.browser,
    tools: applyToolCapabilities([confirmTool]), sitePolicyAllows: () => true,
  });
  const toolCall = {
    type: "toolCall" as const, name: confirmTool.name,
    id: "confirm-request", arguments: { receiptId: receipt.id },
  };
  assert.equal(await hooks.beforeToolCall({
    toolCall, args: { receiptId: receipt.id },
    assistantMessage: { content: [toolCall] } as never, context: {} as never,
  }), undefined);
  const request = await confirmTool.execute("confirm", { receiptId: receipt.id });
  const details = request.details as { approvalRequestId: string; taskId: string };
  assert.equal(details.taskId, intent.taskId);
  assert.equal(value.applications.length, 0);
  assert.equal(approvals.listPending().length, 1);

  const waitingTask = await value.harness.tasks.findRunningByConversation("conversation");
  await value.harness.tasks.finishRun({
    taskId: waitingTask!.id, runId: waitingTask!.activeRunId!,
    taskStatus: "waiting",
    waiting: { reason: "approval", wakeAfter: null, eventTypes: ["approval.accepted"] },
    stopReason: "waiting for receipt confirmation",
  });
  assert.equal((await value.harness.tasks.get(waitingTask!.id)).activeRunId, null);

  await approvals.resolve(details.approvalRequestId, { type: "accept" });
  const afterAccept = (await value.harness.submissions.list(intent.taskId))[0]!;
  assert.ok(afterAccept.userConfirmedAt);
  assert.equal(afterAccept.applicationId, null);
  assert.equal(value.applications.length, 0);

  const synced = await value.submissions.syncReceipt(receipt.id);
  assert.equal(synced.applicationId, "application-1");
  assert.equal(value.applications.length, 1);
  await value.harness.tasks.startRun({
    taskId: waitingTask!.id, wakeCause: "user",
  });

  const repeatedRequest = await confirmTool.execute("confirm-again", {
    receiptId: receipt.id,
  });
  await approvals.resolve(
    (repeatedRequest.details as { approvalRequestId: string }).approvalRequestId,
    { type: "accept" },
  );
  const repeated = (await value.harness.submissions.list(intent.taskId))[0]!;
  assert.equal(repeated.id, receipt.id);
  assert.equal(repeated.applicationId, "application-1");
  assert.equal(value.applications.length, 1);
});

test("submission preparation rejects duplicate Application and unqualified Resume", async () => {
  const duplicate = await setup({ duplicate: true });
  await assert.rejects(
    duplicate.submissions.prepare(PREPARE_INPUT), /重复投递/u,
  );
  const unqualified = await setup({ qualityStatus: "needs_revision" });
  await assert.rejects(
    unqualified.submissions.prepare(PREPARE_INPUT), /质量门槛/u,
  );
});

test("only the Resume chosen at the start can be used", async () => {
  const value = await setup();
  await assert.rejects(
    value.submissions.prepare({ ...PREPARE_INPUT, resumeId: "resume-other" }), /选定的简历/u,
  );
});

test("prepare tool asks the user about each application", async () => {
  const value = await setup();
  const approvals = approvalsOf(value.submissions);
  const prepare = createApplicationSubmissionTools(value.submissions, approvals)[0]!;
  const result = await prepare.execute("prepare", PREPARE_INPUT);
  const details = result.details as { intent: { id: string }; approvalRequestId: string };
  assert.equal(approvals.listPending()[0]?.actionType, "browser.submission_confirm");
  await approvals.resolve(details.approvalRequestId, { type: "accept" });
  assert.ok((await value.harness.submissions.getIntent(details.intent.id)).confirmedByUserAt);
});

test("the final card lists every value the Agent filled in, so each one can be checked", async () => {
  const value = await setup();
  const approvals = approvalsOf(value.submissions);
  const record = (label: string, valueAfter: string) => ({
    fillId: label, label, elementType: "input" as const, valueBefore: "", valueAfter, writtenAt: "",
  });
  const card = async (filled: ReturnType<typeof record>[]) => {
    await createApplicationSubmissionTools(value.submissions, approvals, () => filled)[0]!
      .execute("prepare", PREPARE_INPUT);
    return approvals.listPending().at(-1)!.preview;
  };
  const long = "很".repeat(400);
  const some = await card([record("姓名", "陈晓岚"), record("", "是"), record("自我介绍", long)]);
  assert.equal(some.items?.length, 1);
  assert.equal(some.items![0]!.title, "Agent 填写的内容");
  assert.deepEqual(some.items![0]!.fields!.slice(0, 2), [
    { label: "姓名", value: "陈晓岚" }, { label: "未命名的字段", value: "是" },
  ]);
  assert.ok(some.items![0]!.fields![2]!.value.length < 210, "a long answer is shortened");
  assert.match(some.warnings!.join(""), /只列出 Agent 填写的内容/u);

  const none = await card([]);
  assert.equal(none.items, undefined);
  assert.match(none.warnings!.join(""), /没有 Agent 填写的记录/u, "an empty list is said, not hidden");
});

test("deleting an Application removes its retained submission intent and receipt", async () => {
  const value = await setup();
  const { intent, receipt } = await value.handOver();
  await value.submissions.confirmReceipt(receipt.id, intent.taskId);
  assert.ok(await value.harness.submissions.findByApplication("application-1"));

  await value.harness.submissions.deleteByApplication("application-1");
  assert.equal(await value.harness.submissions.findByApplication("application-1"), undefined);
  await assert.rejects(
    value.harness.submissions.getIntent(receipt.intentId),
    /不存在/u,
  );
});
