import { createUuidV7 } from "../../../sync/uuid-v7.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import type { EnqueueMutation, LocalEntity } from "../sync/local-sync-types.js";
import { liveEntities } from "../sync/readable-records.js";

/**
 * The job that was created together with this application and holds nothing of its own: no
 * description, never edited, named by no resume and no other application. It goes when the
 * application goes, so a slip of the hand leaves nothing behind. `brought`: a job known to have come
 * with another application that is gone by now, such as the one of an earlier table import.
 */
export function companionJob(
  store: Pick<LocalSyncStore, "getEntity" | "listEntities">, application: LocalEntity, brought?: string,
): LocalEntity | undefined {
  const jdId = application.payload.jdId;
  if (typeof jdId !== "string" || !jdId) return undefined;
  let job: LocalEntity | undefined;
  try { job = store.getEntity("job_description", jdId); } catch { return undefined; }
  if (!job || job.operation === "delete" || job.syncStatus === "conflict" || job.syncStatus === "failed") {
    return undefined;
  }
  const { createdAt, updatedAt, rawText, requirements, status, delivery } = job.payload;
  // Both are written in one transaction with one time; a job saved on its own has another.
  const together = createdAt === application.payload.createdAt || jdId === brought;
  const bare = together && updatedAt === createdAt &&
    typeof rawText === "string" && !rawText.trim() && !(Array.isArray(requirements) && requirements.length) &&
    status !== "archived" && !delivery;
  const named = (["application", "resume"] as const).some((type) => liveEntities(store, type)
    .some((other) => other.entityId !== application.entityId && other.payload.jdId === jdId));
  return bare && !named ? job : undefined;
}

/** Writes back, as they were, the records one delete took away. */
export function restoreMutations(
  store: Pick<LocalSyncStore, "getEntity">, removed: readonly LocalEntity[], now: string,
): EnqueueMutation[] {
  return removed.flatMap((entity) => {
    const current = store.getEntity(entity.entityType, entity.entityId);
    if (current?.operation !== "delete") return [];
    return [{
      operationId: createUuidV7(), entityType: entity.entityType, entityId: entity.entityId, action: "create",
      expectedVersion: current.entityVersion, payload: entity.payload, localPayload: entity.payload, createdAt: now,
    } satisfies EnqueueMutation];
  });
}
