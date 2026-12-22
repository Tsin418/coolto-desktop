import type { ApplicationStatusEvent } from "../../../tracker/child-types.js";
import { compareStatusEvents } from "../../../tracker/status-history.js";
import { APPLICATION_STATUSES, type ApplicationStatus } from "../../../tracker/types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import type { LocalEntity } from "../sync/local-sync-types.js";
import { readEach } from "../sync/readable-records.js";
import { liveChildren } from "./tracker-application-scope.js";
import { dateString, enumValue, nullableString, requiredString } from "./tracker-mapping-utils.js";

export class StatusEventReader {
  public constructor(
    private readonly store: Pick<LocalSyncStore, "getEntity" | "listEntities">,
    private readonly initialSync: () => Promise<void>,
  ) {}

  public async list(applicationId?: string): Promise<ApplicationStatusEvent[]> {
    await this.initialSync();
    return readEach(liveChildren(this.store, "application_status_event", applicationId), toStatusEvent)
      .sort(compareStatusEvents);
  }
}

export function toStatusEvent(entity: LocalEntity): ApplicationStatusEvent {
  const value = entity.payload;
  return {
    id: requiredString(value.id, "statusEvent.id"),
    applicationId: requiredString(value.applicationId, "statusEvent.applicationId"),
    fromStatus: value.fromStatus == null ? null : status(value.fromStatus),
    toStatus: status(value.toStatus), reason: nullableString(value.reason, "statusEvent.reason"),
    occurredAt: dateString(value.occurredAt, "statusEvent.occurredAt"),
    operationId: requiredString(value.operationId, "statusEvent.operationId"),
    createdAt: dateString(value.createdAt, "statusEvent.createdAt"),
    ...(value.correction === true ? { correction: true as const } : {}),
  };
}

function status(value: unknown): ApplicationStatus {
  return enumValue(value, APPLICATION_STATUSES, "statusEvent.status");
}
