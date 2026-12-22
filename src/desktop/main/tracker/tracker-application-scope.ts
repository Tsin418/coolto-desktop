import type { SyncEntityType } from "../../../sync/types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import type { LocalEntity } from "../sync/local-sync-types.js";
import { liveEntities } from "../sync/readable-records.js";
import { activeChildren } from "./tracker-mapping-utils.js";
import { requireInterviewLink, type TrackerStorage } from "./tracker-store-utils.js";

type ScopeStorage = Pick<TrackerStorage, "getEntity" | "listEntities">
  & Partial<Pick<LocalSyncStore, "liveEntityIds">>;

/**
 * Active children whose Application is still active. Children left behind by an
 * Application deleted before the cascade existed stay hidden from every listing.
 */
export function liveChildren(
  store: ScopeStorage,
  entityType: SyncEntityType,
  applicationId?: string,
): LocalEntity[] {
  const children = activeChildren(liveEntities(store, entityType), applicationId);
  if (applicationId) return isLiveApplication(store, applicationId) ? children : [];
  const live = store.liveEntityIds?.("application")
    ?? new Set(liveEntities(store, "application").map((entity) => entity.entityId));
  return children.filter((entity) => {
    const owner = entity.payload.applicationId;
    return typeof owner === "string" && live.has(owner);
  });
}

/** A child of a deleted Application is read-only history and cannot be written. */
export function requireLiveApplication(store: ScopeStorage, applicationId: unknown): void {
  if (typeof applicationId !== "string" || !isLiveApplication(store, applicationId)) {
    throw new Error("投递记录不存在");
  }
}

/**
 * Checks the interview link only when it changes, so deleting an interview does not
 * lock the reminders and notes that still point at it.
 */
export function requireChangedInterviewLink(
  store: TrackerStorage,
  applicationId: string,
  currentInterviewId: string | null,
  nextInterviewId: string | null | undefined,
): void {
  const next = nextInterviewId?.trim() || null;
  if (next !== currentInterviewId) requireInterviewLink(store, applicationId, next);
}

function isLiveApplication(store: ScopeStorage, applicationId: string): boolean {
  const entity = store.getEntity("application", applicationId);
  return entity !== undefined && entity.operation !== "delete";
}
