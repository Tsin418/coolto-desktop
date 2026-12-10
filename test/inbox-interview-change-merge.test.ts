import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { InboxSignalInterviewService } from "../src/desktop/main/agent-task/inbox-signal-interview-service.js";
import type { ApplicationSyncStore } from "../src/desktop/main/application-library/application-sync-store.js";
import type { EnqueueMutation, LocalEntity } from "../src/desktop/main/sync/local-sync-types.js";
import { InterviewProposalService } from "../src/desktop/main/tracker/interview-proposal-service.js";
import { InterviewSyncStore } from "../src/desktop/main/tracker/interview-sync-store.js";
import type { SyncEntityType } from "../src/sync/types.js";
import type { InterviewInput } from "../src/tracker/child-types.js";

class MemoryStorage {
  readonly entities = new Map<string, LocalEntity>();
  readonly mutations: EnqueueMutation[] = [];
  key(type: SyncEntityType, id: string) { return `${type}:${id}`; }
  getEntity(type: SyncEntityType, id: string) { return this.entities.get(this.key(type, id)); }
  listEntities(type: SyncEntityType) {
    return [...this.entities.values()].filter((item) => item.entityType === type);
  }
  enqueue(mutation: EnqueueMutation) {
    this.mutations.push(structuredClone(mutation));
    this.entities.set(this.key(mutation.entityType, mutation.entityId), {
      entityType: mutation.entityType, entityId: mutation.entityId,
      entityVersion: mutation.expectedVersion ?? 0, localVersion: 1, syncStatus: "pending",
      operation: mutation.action === "delete" ? "delete" : "upsert",
      changedAt: mutation.createdAt!,
      payload: structuredClone(mutation.localPayload ?? mutation.payload),
    });
    return mutation.operationId;
  }
}

const original: InterviewInput = {
  roundNumber: 1, interviewType: "video", scheduledAt: "2026-12-12T02:00:00.000Z",
  timezone: "Asia/Shanghai", durationMinutes: 60, locationOrLink: "Room 5",
  interviewer: "Lin", status: "scheduled",
};
const moved = "2026-12-14T02:00:00.000Z";

test("time-only inbox interview_change keeps location, interviewer and duration", async () => {
  const value = await setup();
  const proposal = await value.service.prepare({
    signalId: value.signalId, mutation: "update", interviewId: value.interviewId,
    value: { roundNumber: 1, interviewType: "video", scheduledAt: moved,
      timezone: "Asia/Shanghai", status: "scheduled" },
  });
  assert.equal(proposal.next.locationOrLink, "Room 5");
  const result = await value.service.execute(proposal.id);
  assert.equal(result.scheduledAt, moved);
  assert.equal(result.locationOrLink, "Room 5");
  assert.equal(result.interviewer, "Lin");
  assert.equal(result.durationMinutes, 60);
});

test("user edit while the inbox card is pending rejects execute and keeps the edit", async () => {
  const value = await setup();
  const proposal = await value.service.prepare({
    signalId: value.signalId, mutation: "update", interviewId: value.interviewId,
    value: { ...original, scheduledAt: moved },
  });
  const edit = await value.proposals.prepareUpdate(value.interviewId,
    { ...original, interviewer: "Wang", locationOrLink: "Room 9" });
  await value.proposals.execute(edit.id);
  const writes = value.memory.mutations.length;
  await assert.rejects(() => value.service.execute(proposal.id), /记录已发生变化/u);
  const stored = await value.interviews.get(value.interviewId);
  assert.equal(stored.interviewer, "Wang");
  assert.equal(stored.locationOrLink, "Room 9");
  assert.equal(stored.scheduledAt, original.scheduledAt);
  assert.equal(value.memory.mutations.length, writes);
});

test("approved inbox interview_change still applies the carried fields", async () => {
  const value = await setup();
  const proposal = await value.service.prepare({
    signalId: value.signalId, mutation: "update", interviewId: value.interviewId,
    value: { ...original, scheduledAt: moved, locationOrLink: "Room 7",
      interviewer: null, durationMinutes: 45 },
  });
  const result = await value.service.execute(proposal.id);
  assert.equal(result.scheduledAt, moved);
  assert.equal(result.locationOrLink, "Room 7");
  assert.equal(result.interviewer, null);
  assert.equal(result.durationMinutes, 45);
  assert.equal((await value.service.execute(proposal.id)).id, result.id);
});

async function setup() {
  const memory = new MemoryStorage();
  memory.entities.set("application:app", {
    entityType: "application", entityId: "app", entityVersion: 1, localVersion: 1,
    syncStatus: "clean", operation: "upsert", changedAt: "2026-12-01T00:00:00.000Z", payload: {},
  });
  const interviews = new InterviewSyncStore(memory, () => undefined, async () => undefined);
  const created = await interviews.create("app", original, "round-1");
  // Age the record so a later edit always gets a different updatedAt.
  memory.getEntity("interview_round", created.id)!.payload.updatedAt = "2026-12-01T00:00:00.000Z";
  const proposals = new InterviewProposalService(interviews);
  const harness = new AgentHarnessServices(
    "owner", new AgentHarnessStateRepository("owner", new MemoryAgentHarnessStatePersistence()),
  );
  const task = await harness.tasks.create("conversation", "Track interviews");
  const now = Date.now();
  await harness.grants.create({
    ownerId: "owner", taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: [], blockedDomains: [],
    allowedActions: ["tracker.interview.update", "task.lifecycle"],
    jobCriteria: {}, assetPolicy: {}, answerPolicy: {},
    connectorPolicy: { appSchedule: true, scheduleMailDirections: ["received"] },
    submissionBudget: {}, unattended: true,
    validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 60_000).toISOString(), policyVersion: "be5",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  await harness.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  const event = await harness.events.enqueue({
    taskId: task.id, source: "mail", type: "mail.message_received",
    trust: "external_untrusted", occurredAt: "2026-12-10T10:00:00Z",
    dedupeKey: "change", payloadRef: null, payloadHash: "change",
  });
  const signal = await harness.signals.record({
    taskId: task.id, eventId: event.id, provider: "gmail", connectionId: "gmail-1",
    direction: "received", sourceMessageId: "change", sourceMessageHash: "change",
    sender: "jobs@example.com", subject: "Interview moved",
    receivedAt: "2026-12-10T10:00:00Z", kind: "interview_change", confidence: 96,
    applicationId: "app", rationale: "moved", evidenceQuotes: ["moved to Monday 10:00"],
  });
  const applications = { getApplication: async () => ({
    id: "app", companyName: "Acme", roleName: "Backend", status: "interviewing",
  }) } as unknown as ApplicationSyncStore;
  const service = new InboxSignalInterviewService(
    "conversation", harness, applications, interviews, proposals,
  );
  return { memory, interviews, proposals, service, signalId: signal.id, interviewId: created.id };
}
