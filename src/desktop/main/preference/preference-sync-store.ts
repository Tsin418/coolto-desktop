import type { LocalEntity, EnqueueMutation, SyncIssue } from "../sync/local-sync-types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { liveEntities, readEach } from "../sync/readable-records.js";
import type {
  PreferenceListFilterV1,
  PreferenceReaderV1,
  PreferenceV1,
} from "../../../preference/types.js";
import {
  toPreference,
  toPreferenceDeletePayload,
  toPreferenceLocalPayload,
  toPreferenceMutationPayload,
} from "./preference-sync-mapping.js";

export class PreferenceSyncStore implements PreferenceReaderV1 {
  public constructor(
    public readonly ownerId: string,
    private readonly local: LocalSyncStore,
    private readonly trigger: () => void,
    private readonly fromProfile?: () => Promise<PreferenceV1[]>,
  ) {}

  /** The rules in use: those of the profile and the ones saved on their own. */
  public async listPreferences(filter: PreferenceListFilterV1 = {}): Promise<PreferenceV1[]> {
    const derived = await this.fromProfile?.().catch(() => []) ?? [];
    return [...derived.filter((rule) => matchesFilter(rule, filter)), ...await this.listStored(filter)];
  }

  /** Without what the profile says: these can be changed one by one. */
  public async listStored(filter: PreferenceListFilterV1 = {}): Promise<PreferenceV1[]> {
    return this.listLocalEntries(filter)
      .filter((entity) => entity.syncStatus !== "conflict" && entity.syncStatus !== "failed")
      .map((entity) => toPreference(entity, this.ownerId))
      .filter((preference) => preference.status === "active" && preference.deletedAt === null)
      .sort((left, right) => left.id.localeCompare(right.id));
  }

  public async listAll(filter: PreferenceListFilterV1 = {}): Promise<PreferenceV1[]> {
    return this.listLocal(filter);
  }

  public async getPreference(id: string): Promise<PreferenceV1 | null> {
    const entity = this.local.getEntity("user_preference", id);
    if (!entity || entity.operation === "delete") return null;
    return toPreference(entity, this.ownerId);
  }

  public currentEntity(id: string): LocalEntity {
    const entity = this.local.getEntity("user_preference", id);
    if (!entity || entity.operation === "delete") throw new Error("这条偏好已不存在");
    if (toPreference(entity, this.ownerId).deletedAt !== null) throw new Error("这条偏好已删除");
    return entity;
  }

  public getSyncIssue(id: string): SyncIssue | undefined {
    return this.local.getSyncIssue("user_preference", id);
  }

  public enqueueCreate(operationId: string, preference: PreferenceV1): void {
    this.enqueue({
      operationId, entityId: preference.id, action: "create", expectedVersion: null,
      payload: toPreferenceMutationPayload(preference, this.ownerId),
      localPayload: toPreferenceLocalPayload(preference),
    });
  }

  public enqueueUpdate(operationId: string, entity: LocalEntity, preference: PreferenceV1): void {
    this.enqueue({
      operationId, entityId: entity.entityId, action: "update", expectedVersion: entity.entityVersion,
      payload: toPreferenceMutationPayload(preference, this.ownerId),
      localPayload: toPreferenceLocalPayload(preference),
    });
  }

  public enqueueDelete(operationId: string, entity: LocalEntity, preference: PreferenceV1): void {
    this.enqueue({
      operationId, entityId: entity.entityId, action: "delete", expectedVersion: entity.entityVersion,
      payload: toPreferenceDeletePayload(this.ownerId), localPayload: toPreferenceLocalPayload(preference),
    });
  }

  public acceptServer(id: string): void {
    this.local.acceptServer("user_preference", id);
    this.trigger();
  }

  public replaceBlocked(operationId: string, entity: LocalEntity, preference: PreferenceV1, expectedVersion: number): void {
    this.local.replaceBlocked({
      operationId, entityType: "user_preference", entityId: entity.entityId,
      action: "update", expectedVersion,
      payload: toPreferenceMutationPayload(preference, this.ownerId),
      localPayload: toPreferenceLocalPayload(preference),
    });
    this.trigger();
  }

  private enqueue(input: Omit<EnqueueMutation, "entityType">): void {
    this.local.enqueue({ ...input, entityType: "user_preference" });
    this.trigger();
  }

  private listLocal(filter: PreferenceListFilterV1): PreferenceV1[] {
    return readEach(this.listLocalEntries(filter), (entity) => toPreference(entity, this.ownerId))
      .sort((left, right) => left.id.localeCompare(right.id));
  }

  private listLocalEntries(filter: PreferenceListFilterV1): LocalEntity[] {
    return readEach(liveEntities(this.local, "user_preference"), (entity) =>
      ({ entity, matches: matchesFilter(toPreference(entity, this.ownerId), filter) }))
      .flatMap(({ entity, matches }) => matches ? [entity] : []);
  }
}

function matchesFilter(preference: PreferenceV1, filter: PreferenceListFilterV1): boolean {
  if (filter.kind && preference.scope.kind !== filter.kind) return false;
  if (filter.targetFingerprint && preference.scope.targetFingerprint !== filter.targetFingerprint) return false;
  if (filter.domain && preference.scope.domain !== filter.domain) return false;
  return filter.includeDisabled === true || preference.deletedAt === null;
}
