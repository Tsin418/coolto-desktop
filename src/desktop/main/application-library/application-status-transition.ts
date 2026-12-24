import { createHash } from "node:crypto";

import { createUuidV7 } from "../../../sync/uuid-v7.js";
import { assertApplicationTransition, interviewAdvances } from "../../../tracker/application-status.js";
import type {
  ApplicationRecord,
  ApplicationTransitionInput,
} from "../../../tracker/types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import type { EnqueueMutation, LocalEntity } from "../sync/local-sync-types.js";
import {
  buildTransitionedApplication,
  toApplicationTransitionPayload,
} from "./application-sync-mapping.js";
import { toApplicationRecord } from "./application-sync-normalizer.js";

/** The status and its history event must land in one transaction. */
export type StatusTransitionStorage = Pick<LocalSyncStore, "getEntity" | "enqueue" | "enqueueMany">;

/**
 * True when this operationId already wrote its status event, so a retry is a no-op.
 * Reusing the operationId for a different transition is refused.
 */
export function isRecordedTransition(
  store: StatusTransitionStorage,
  applicationId: string,
  input: ApplicationTransitionInput,
  operationId: string,
): boolean {
  const recorded = store.getEntity("application_status_event", statusEventId(operationId));
  if (!recorded) return false;
  const event = recorded.payload;
  const occurredAt = input.occurredAt == null
    ? event.occurredAt
    : normalizeOccurredAt(input.occurredAt);
  if (
    event.applicationId !== applicationId ||
    event.toStatus !== input.toStatus ||
    event.reason !== normalizeReason(input.reason) ||
    Boolean(event.correction) !== Boolean(input.correction) ||
    event.occurredAt !== occurredAt
  ) {
    throw new Error("operationId 已被另一条本地同步操作使用");
  }
  return true;
}

/** Writes the status change and its status history event in one Outbox transaction. */
export function enqueueStatusTransition(
  store: StatusTransitionStorage,
  entity: LocalEntity,
  current: ApplicationRecord,
  input: ApplicationTransitionInput,
  operationId: string,
): void {
  store.enqueueMany(statusTransitionMutations(entity, current, input, operationId));
}

/**
 * The step to 面试 that belongs to an interview the user arranges, to be written with it;
 * empty when the application is already there or is over.
 */
export function interviewAdvanceMutations(entity: LocalEntity): EnqueueMutation[] {
  const current = toApplicationRecord(entity);
  return interviewAdvances(current.status)
    ? statusTransitionMutations(entity, current, { toStatus: "interviewing" }, createUuidV7()) : [];
}

/** The writes of one status change, checked like any other; for an application written in the same go. */
export function statusTransitionTo(entity: LocalEntity, input: ApplicationTransitionInput): EnqueueMutation[] {
  const current = toApplicationRecord(entity);
  assertApplicationTransition(current.status, input);
  return statusTransitionMutations(entity, current, input, createUuidV7());
}

function statusTransitionMutations(
  entity: LocalEntity,
  current: ApplicationRecord,
  input: ApplicationTransitionInput,
  operationId: string,
): EnqueueMutation[] {
  const now = new Date().toISOString();
  const reason = normalizeReason(input.reason);
  const occurredAt = input.occurredAt == null ? now : normalizeOccurredAt(input.occurredAt);
  // A corrected rejection leaves no reason on the record; the history keeps it.
  const rejectionReason = input.toStatus === "rejected"
    ? reason ?? current.rejectionReason
    : input.correction ? null : current.rejectionReason;
  const eventId = statusEventId(operationId);
  const event = {
    applicationId: current.id,
    fromStatus: current.status,
    toStatus: input.toStatus,
    reason,
    occurredAt,
    operationId,
    ...(input.correction ? { correction: true } : {}),
  };
  return [
    {
      operationId: derivedUuid("application-status-event-operation", operationId),
      entityType: "application_status_event",
      entityId: eventId,
      action: "create",
      expectedVersion: null,
      payload: event,
      localPayload: { id: eventId, ...event, createdAt: now },
      createdAt: now,
    },
    {
      operationId,
      entityType: "application",
      entityId: entity.entityId,
      action: "transition",
      expectedVersion: entity.entityVersion,
      payload: toApplicationTransitionPayload(input),
      localPayload: {
        ...buildTransitionedApplication(current, input.toStatus, now),
        rejectionReason,
      },
      createdAt: now,
    },
  ];
}

function statusEventId(operationId: string): string {
  return derivedUuid("application-status-event", operationId);
}

/** Name-based UUIDv8 (SHA-256), so a retried operationId maps to the same event. */
function derivedUuid(label: string, operationId: string): string {
  const bytes = createHash("sha256").update(`${label}\0${operationId}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x80;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return [
    hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20),
  ].join("-");
}

function normalizeReason(reason: string | null | undefined): string | null {
  return reason?.trim() || null;
}

function normalizeOccurredAt(value: string): string {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) throw new Error("状态发生时间无效");
  return new Date(time).toISOString();
}
