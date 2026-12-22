import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { emptyAgentHarnessState, type AgentHarnessStateV1 } from "../src/agent-task/agent-harness-state.js";
import { pruneAgentHarnessState } from "../src/agent-task/agent-harness-retention.js";
import type { EnvironmentEventV1 } from "../src/agent-task/environment-event-types.js";
import type { SubmissionIntentV1, SubmissionReceiptV1 } from "../src/agent-task/submission-types.js";
import { TaskLifecycleController } from "../src/agent-task/task-lifecycle-controller.js";
import type { AgentCheckpointV1, AgentRunV1, AgentTaskV1 } from "../src/agent-task/task-types.js";

const OWNER = "0190f0f0-0000-7000-8000-000000000000";
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 22);
const at = (daysAgo: number, offset = 0) => new Date(NOW - daysAgo * DAY + offset).toISOString();

class CountingPersistence extends MemoryAgentHarnessStatePersistence {
  last = 0;
  override async save(state: AgentHarnessStateV1) {
    this.last = JSON.stringify(state).length;
    await super.save(state);
  }
}

async function loopTask(persistence: MemoryAgentHarnessStatePersistence) {
  const repository = new AgentHarnessStateRepository(OWNER, persistence);
  const services = new AgentHarnessServices(OWNER, repository);
  const task = await services.tasks.create("conv", "watch mail");
  const now = Date.now();
  const grant = await services.grants.create({
    ownerId: OWNER, taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: ["mail.example"], blockedDomains: [],
    allowedActions: ["task.lifecycle", "mail.read"], jobCriteria: {}, assetPolicy: {},
    answerPolicy: {}, submissionBudget: {}, unattended: true,
    validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 365 * DAY).toISOString(), policyVersion: "v1",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  const cycle = async (index: number) => {
    const event = await services.events.enqueue({
      taskId: task.id, source: "timer", type: "timer.ready", trust: "trusted_system",
      occurredAt: new Date().toISOString(), dedupeKey: `timer:${task.id}:${index}`,
      payloadRef: null, payloadHash: task.goalHash,
    });
    const run = await services.tasks.startRun({
      taskId: task.id, wakeCause: "timer", wakeEventIds: [event.id],
    });
    for (let call = 0; call < 8; call += 1) {
      await services.policyDecisions.recordIfActiveRun(task.id, run.id, {
        version: 1, ownerId: OWNER, taskId: task.id, runId: run.id,
        toolCallId: `call_${index}_${call}_abcdefghijklmnop`, decision: "allow",
        reasonCode: "grant_allowed", requestHash: "a".repeat(64), grantId: grant.id,
        grantHash: grant.contentHash, currentStage: "observe", stageTransitionId: null,
        actionTokenId: null, decidedAt: new Date().toISOString(),
      });
    }
    await new TaskLifecycleController("conv", services).wait({
      reason: "timer", wakeAfter: new Date(Date.now() + 300_000).toISOString(), summary: "poll again",
    });
    return run;
  };
  return { repository, services, task, cycle };
}

test("a 5-minute loop's saved history reaches a steady size instead of growing every poll", async () => {
  const persistence = new CountingPersistence();
  const { repository, services, task, cycle } = await loopTask(persistence);
  const sizes: number[] = [];
  let sequence = 0;
  for (let index = 0; index < 150; index += 1) {
    sequence = (await cycle(index)).sequence;
    sizes.push(persistence.last);
  }
  const growth = sizes.at(-1)! - sizes[119]!;
  assert.ok(growth < 5_000, `30 more polls still added ${growth} bytes`);
  assert.ok(sizes.at(-1)! < 1_000_000, `state is ${sizes.at(-1)} bytes`);
  // Trimmed runs must not make run numbers repeat.
  assert.equal(sequence, 150);
  // The task itself, its checkpoint and the wake it is waiting for are untouched.
  const current = await services.tasks.get(task.id);
  assert.equal(current.status, "waiting");
  assert.equal((await services.tasks.latestCheckpoint(task.id))?.id, current.latestCheckpointId);
  const checkpoints = await repository.read((state) => state.checkpoints.map((value) => value.id));
  assert.ok(checkpoints.includes(current.latestCheckpointId!));
});

test("history caps never touch another task, pending wakes, mail or the user's control events", () => {
  const state = emptyAgentHarnessState(OWNER);
  state.tasks = [task("busy", "waiting"), task("quiet", "waiting")];
  state.runs = [run("quiet", "quiet-run", 1), ...many(400, (i) => run("busy", `busy-${i}`, i + 1))];
  state.checkpoints = [
    checkpoint("quiet", "quiet-checkpoint"),
    ...many(100, (i) => checkpoint("busy", `checkpoint-${i}`)),
  ];
  state.tasks[1]!.latestCheckpointId = "quiet-checkpoint";
  state.events = [
    event("busy", "takeover", { source: "user", type: "user.takeover" }),
    event("busy", "approval", { source: "approval", type: "approval.accepted" }),
    event("busy", "mail-read", { source: "mail", type: "mail.message_received" }),
    event("busy", "timer-unhandled", { status: "delivered" }),
    event("busy", "timer-pending", { status: "pending" }),
    event("quiet", "quiet-timer", {}),
    ...many(400, (i) => event("busy", `timer-${i}`, {})),
  ];
  pruneAgentHarnessState(state, NOW);
  assert.ok(state.runs.length < 400);
  assert.ok(state.checkpoints.length < 100);
  assert.ok(state.events.length < 400);
  assert.ok(state.runs.some((value) => value.id === "quiet-run"));
  assert.ok(state.runs.some((value) => value.id === "busy-399"), "the newest run stays");
  assert.ok(state.checkpoints.some((value) => value.id === "quiet-checkpoint"));
  const events = new Set(state.events.map((value) => value.id));
  for (const id of ["takeover", "approval", "mail-read", "timer-unhandled", "timer-pending",
    "quiet-timer", "timer-399"]) {
    assert.ok(events.has(id), `${id} must be kept`);
  }
});

test("a running run survives every cap even when it is the oldest entry", () => {
  const state = emptyAgentHarnessState(OWNER);
  state.tasks = [{ ...task("busy", "running"), activeRunId: "live", latestCheckpointId: "live-checkpoint" }];
  state.runs = [{ ...run("busy", "live", 1), status: "running", endedAt: null },
    ...many(400, (i) => run("busy", `old-${i}`, i + 2))];
  state.checkpoints = [checkpoint("busy", "live-checkpoint"),
    ...many(100, (i) => checkpoint("busy", `checkpoint-${i}`))];
  state.policyDecisions = many(2_000, (i) => ({
    version: 1 as const, ownerId: OWNER, taskId: "busy", runId: i < 5 ? "live" : "old-1",
    toolCallId: `call-${i}`, decision: "allow" as const, reasonCode: "grant_allowed",
    requestHash: "hash", grantId: "grant", grantHash: "hash", actionTokenId: null,
    decidedAt: at(1, i),
  }));
  pruneAgentHarnessState(state, NOW);
  assert.ok(state.runs.some((value) => value.id === "live"));
  assert.ok(state.checkpoints.some((value) => value.id === "live-checkpoint"));
  assert.ok(state.policyDecisions.length < 2_000);
  assert.equal(state.policyDecisions.filter((value) => value.runId === "live").length, 5);
});

test("evidence against a duplicate submission outlives the 90-day window", () => {
  const state = emptyAgentHarnessState(OWNER);
  state.tasks = [task("apply", "canceled")];
  state.runs = [run("apply", "run-1", 1), run("apply", "run-2", 2)];
  state.submissionIntents = [
    intent("intent-pending", { actionTokenId: "token-pending", submissionReceiptId: "receipt-pending" }),
    // Clicked, then the app died before any receipt existed.
    intent("intent-open", { actionTokenId: "token-open" }),
  ];
  state.submissionReceipts = [submissionReceipt("receipt-pending", "action-pending")];
  state.actionTokens = [
    token("token-pending", "action-pending"), token("token-open", null), token("token-stale", null),
  ];
  state.actionReceipts = [
    actionReceipt("action-pending", "succeeded"), actionReceipt("action-uncertain", "uncertain"),
    actionReceipt("action-ordinary", "succeeded"),
  ];
  pruneAgentHarnessState(state, NOW);
  assert.deepEqual(state.submissionIntents.map((value) => value.id), ["intent-pending", "intent-open"]);
  assert.deepEqual(state.submissionReceipts.map((value) => value.id), ["receipt-pending"]);
  assert.deepEqual(state.actionTokens.map((value) => value.id), ["token-pending", "token-open"]);
  assert.deepEqual(state.actionReceipts.map((value) => value.id), ["action-pending", "action-uncertain"]);
});

test("only superseded lead evaluations are trimmed; the latest per lead always stays", () => {
  const state = emptyAgentHarnessState(OWNER);
  state.tasks = [task("scout", "waiting")];
  const evaluation = (leadId: string, index: number) => ({
    version: 1 as const, id: `${leadId}-${index}`, ownerId: OWNER, taskId: "scout", leadId,
    runId: "run", score: 80, shortlisted: true, rationale: "fit", evidenceRefs: [], createdAt: at(1, index),
  });
  state.leadEvaluations = [evaluation("rare", 0), ...many(5_000, (i) => evaluation(`lead-${i % 5}`, i))];
  pruneAgentHarnessState(state, NOW);
  assert.ok(state.leadEvaluations.length < 1_000, `${state.leadEvaluations.length} kept`);
  const kept = new Set(state.leadEvaluations.map((value) => value.id));
  for (const id of ["rare-0", "lead-0-4995", "lead-1-4996", "lead-2-4997", "lead-3-4998", "lead-4-4999"]) {
    assert.ok(kept.has(id), id);
  }
});

function many<T>(count: number, build: (index: number) => T): T[] {
  return Array.from({ length: count }, (_value, index) => build(index));
}
function task(id: string, status: AgentTaskV1["status"]): AgentTaskV1 {
  return {
    version: 1, id, ownerId: OWNER, conversationId: "conv", capabilityProfile: "browser_enhance",
    goal: id, goalHash: "hash", grantId: null, status, waiting: null, activeRunId: null,
    latestCheckpointId: null, createdAt: at(200), updatedAt: at(1), terminalAt: null,
  };
}
function run(taskId: string, id: string, sequence: number): AgentRunV1 {
  return {
    version: 1, id, taskId, ownerId: OWNER, sequence, wakeCause: "timer", wakeEventIds: [],
    status: "waiting", modelCalls: 0, toolCalls: 0, startedAt: at(2, sequence),
    endedAt: at(2, sequence + 1), stopReason: null,
  };
}
function checkpoint(taskId: string, id: string): AgentCheckpointV1 {
  return {
    version: 1, id, ownerId: OWNER, taskId, runId: "run", conversationId: "conv",
    lastMessageTimestamp: null, conversationUpdatedAt: at(2), grantHash: "hash",
    lastAcknowledgedEventId: null, receiptCursor: null, browserRefs: [], createdAt: at(2),
  };
}
function event(taskId: string, id: string, patch: Partial<EnvironmentEventV1>): EnvironmentEventV1 {
  return {
    version: 1, id, ownerId: OWNER, taskId, source: "timer", type: "timer.ready",
    trust: "trusted_system", occurredAt: at(100), receivedAt: at(100), dedupeKey: id,
    payloadRef: null, payloadHash: "hash", status: "acknowledged", deliveryAttempts: 1,
    deliveredAt: at(100), acknowledgedAt: at(100), ...patch,
  };
}
function intent(id: string, patch: Partial<SubmissionIntentV1>): SubmissionIntentV1 {
  return {
    version: 1, id, ownerId: OWNER, taskId: "apply", runId: "run-1", actionTokenId: null,
    applicationProposalId: "proposal", jdId: "jd", resumeId: "resume", resumeTitle: "Resume",
    resumeContentHash: "a".repeat(64), company: "Acme", role: "Engineer",
    targetUrl: "https://jobs.example/apply", tabId: "tab", submitFillId: "submit",
    preparedAt: at(120), expiresAt: at(120), confirmedByUserAt: at(120), rejectedByUserAt: null,
    startedAt: at(120), submissionReceiptId: null, ...patch,
  };
}
function submissionReceipt(id: string, actionReceiptId: string): SubmissionReceiptV1 {
  return {
    version: 1, id, ownerId: OWNER, taskId: "apply", runId: "run-1", intentId: "intent-pending",
    actionReceiptId, jdId: "jd", resumeId: "resume", resumeContentHash: "a".repeat(64),
    company: "Acme", role: "Engineer", targetUrl: "https://jobs.example/apply",
    siteApplicationId: null, status: "pending", applicationId: null, userConfirmedAt: null,
    createdAt: at(120),
  };
}
function token(id: string, receiptId: string | null) {
  return {
    version: 1 as const, id, ownerId: OWNER, taskId: "apply", runId: "run-1",
    toolName: "browser_submit", requestHash: "hash", grantHash: "hash",
    targetOrigin: "https://jobs.example", tabId: "tab", observationHash: null, expiresAt: at(120),
    consumedAt: receiptId ? at(120) : null, receiptId,
  };
}
function actionReceipt(id: string, status: "succeeded" | "uncertain") {
  return {
    version: 1 as const, id, ownerId: OWNER, taskId: "apply", runId: "run-1", toolCallId: id,
    toolName: "browser_submit", requestHash: id, targetOrigin: null, status,
    observationBeforeHash: null, observationAfterHash: null, evidenceRefs: [], proposalId: null,
    errorCode: null, createdAt: at(120),
  };
}
