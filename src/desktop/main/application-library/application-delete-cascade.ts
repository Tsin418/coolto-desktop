import { createHash } from "node:crypto";

import type { SyncEntityType } from "../../../sync/types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { liveEntities } from "../sync/readable-records.js";
import type { EnqueueMutation, LocalEntity } from "../sync/local-sync-types.js";
import { activeChildren } from "../tracker/tracker-mapping-utils.js";

type CascadeStorage = Pick<LocalSyncStore, "listEntities">;

/** Interview, Note, Reminder and status history belong to one Application and go with it. */
const CHILD_TYPES: ReadonlyArray<readonly [SyncEntityType, string]> = [
  ["interview_round", "面试记录"],
  ["application_note", "笔记"],
  ["reminder", "提醒"],
  ["application_status_event", "状态历史"],
];

/**
 * The Application delete plus a delete for each of its active children, written the
 * same way each child store deletes one (tombstone keeps the content). Child operation
 * ids derive from the Application delete's id, so a retried batch is recognised by the
 * Outbox instead of duplicated. The Application delete comes last.
 */
export function applicationDeleteMutations(
  store: CascadeStorage,
  application: LocalEntity,
  operationId: string,
  now: string,
  /** The job that goes with it; see `companionJob`. */
  job?: LocalEntity,
): EnqueueMutation[] {
  const children = CHILD_TYPES.flatMap(([entityType, label]) =>
    activeChildren(liveEntities(store, entityType), application.entityId).map((child) => {
      // Same gate as deleting the child on its own (requireActive).
      if (child.syncStatus === "conflict" || child.syncStatus === "failed") {
        throw new Error(`请先处理${label}的保存问题`);
      }
      return deleteMutation(child, childOperationId(operationId, child), now);
    }));
  const alone = job ? [deleteMutation(job, childOperationId(operationId, job), now)] : [];
  return [...children, ...alone, deleteMutation(application, operationId, now)];
}

function deleteMutation(entity: LocalEntity, operationId: string, now: string): EnqueueMutation {
  return {
    operationId,
    entityType: entity.entityType,
    entityId: entity.entityId,
    action: "delete",
    expectedVersion: entity.entityVersion,
    payload: {},
    localPayload: structuredClone(entity.payload),
    createdAt: now,
  };
}

/** Name-based UUIDv8 (SHA-256): the same delete always yields the same child ids. */
function childOperationId(operationId: string, child: LocalEntity): string {
  const bytes = createHash("sha256")
    .update(`application-delete-cascade\0${operationId}\0${child.entityType}\0${child.entityId}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x80;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return [
    hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20),
  ].join("-");
}
