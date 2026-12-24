import { createUuidV7 } from "../../../sync/uuid-v7.js";
import { assertApplicationTransition } from "../../../tracker/application-status.js";
import type {
  ApplicationCreateInput,
  ApplicationListOptions,
  ApplicationListResult,
  ApplicationRecord,
  ApplicationReferenceOptions,
  ApplicationTombstone,
  ApplicationTransitionInput,
  ApplicationUpdateInput,
} from "../../../tracker/types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { liveEntities, readEach } from "../sync/readable-records.js";
import type { EnqueueMutation, LocalEntity } from "../sync/local-sync-types.js";
import { ApplicationAssets, type ApplicationAssetLinks, type ApplicationFileReader } from "./application-assets.js";
import { newJobMutation, type NewApplicationJob } from "./application-new-job.js";
import { applicationDeleteMutations } from "./application-delete-cascade.js";
import {
  enqueueStatusTransition,
  isRecordedTransition,
  type StatusTransitionStorage,
} from "./application-status-transition.js";
import {
  buildLocalApplication,
  buildUpdatedApplication,
  filterApplications,
  toApplicationCreatePayload,
  toApplicationUpdatePayload,
} from "./application-sync-mapping.js";
import { APPLICATION_CHANGED } from "./application-write-proposal-service.js";
import {
  toApplicationRecord,
  toApplicationTombstone,
} from "./application-sync-normalizer.js";

type ApplicationStorage = StatusTransitionStorage & Pick<
  LocalSyncStore,
  "getEntity" | "listEntities" | "resolveCreateIdentity" | "enqueue"
>;

/** Local-first Application aggregate store. Child Tracker entities stay separate, but go with its delete. */
export class ApplicationSyncStore {
  public readonly assets: ApplicationAssets;

  public constructor(
    private readonly store: ApplicationStorage,
    private readonly trigger: () => void,
    resumeFiles?: ApplicationFileReader,
  ) {
    this.assets = new ApplicationAssets(store, resumeFiles);
  }

  public async listApplications(
    options: ApplicationListOptions = {},
  ): Promise<ApplicationListResult> {
    const applications = readEach(liveEntities(this.store, "application"), toApplicationRecord);
    const { items, nextCursor } = filterApplications(applications, options);
    return { items, nextCursor };
  }

  public async getApplication(id: string): Promise<ApplicationRecord> {
    return toApplicationRecord(this.#active(id));
  }

  public async listReferenceOptions(): Promise<ApplicationReferenceOptions> {
    return this.assets.options();
  }

  /**
   * `sent`: what a submission that already happened used; its job or resume may be gone by now.
   * `job` is not saved yet and is written in the same transaction, so neither stays without the other.
   */
  public async createApplication(
    input: ApplicationCreateInput,
    sent?: ApplicationAssetLinks,
    job?: NewApplicationJob,
  ): Promise<ApplicationRecord> {
    const snapshots = await this.assets.snapshots(job ? { ...input, jdId: null } : input, undefined, sent);
    const request = identityRequest(input);
    const identity = input.idempotencyKey
      ? this.store.resolveCreateIdentity("application", input.idempotencyKey, request)
      : { entityId: createUuidV7(), operationId: createUuidV7() };
    const existing = this.store.getEntity("application", identity.entityId);
    if (existing?.operation === "delete") throw new Error("这张卡片保存过的内容已被删除，请重新添加");
    if (existing) return toApplicationRecord(existing);
    const now = new Date().toISOString();
    const creation: EnqueueMutation = {
      operationId: identity.operationId,
      entityType: "application",
      entityId: identity.entityId,
      action: "create",
      expectedVersion: null,
      payload: toApplicationCreatePayload(input, snapshots),
      localPayload: buildLocalApplication(identity.entityId, input, snapshots, now),
      createdAt: now,
    };
    if (job) this.store.enqueueMany([newJobMutation(job, now), creation]);
    else this.store.enqueue(creation);
    return this.#finish(identity.entityId);
  }

  public async updateApplication(
    id: string,
    input: ApplicationUpdateInput,
    operationId = createUuidV7(),
  ): Promise<ApplicationRecord> {
    const before = this.#active(id);
    const snapshots = await this.assets.snapshots(input, toApplicationRecord(before));
    const entity = this.#active(id);
    // Another edit landed while the files were read: this update replaces every field.
    if (entity.localVersion !== before.localVersion) throw new Error(APPLICATION_CHANGED);
    const current = toApplicationRecord(entity);
    const now = new Date().toISOString();
    this.store.enqueue({
      operationId,
      entityType: "application",
      entityId: entity.entityId,
      action: "update",
      expectedVersion: entity.entityVersion,
      payload: toApplicationUpdatePayload(input, snapshots.resumeFileId),
      localPayload: buildUpdatedApplication(current, input, snapshots, now),
      createdAt: now,
    });
    return this.#finish(entity.entityId);
  }

  public async transitionApplication(
    id: string,
    input: ApplicationTransitionInput,
    operationId = createUuidV7(),
  ): Promise<ApplicationRecord> {
    const entity = this.#active(id);
    const current = toApplicationRecord(entity);
    if (isRecordedTransition(this.store, current.id, input, operationId)) return current;
    assertApplicationTransition(current.status, input);
    enqueueStatusTransition(this.store, entity, current, input, operationId);
    return this.#finish(entity.entityId);
  }

  public async deleteApplication(
    id: string,
    operationId = createUuidV7(),
  ): Promise<ApplicationTombstone> {
    const entity = this.#active(id);
    const now = new Date().toISOString();
    // Its interviews, notes, reminders and status history are deleted in the same transaction.
    this.store.enqueueMany(applicationDeleteMutations(this.store, entity, operationId, now));
    this.trigger();
    const tombstone = this.store.getEntity("application", entity.entityId);
    if (!tombstone) throw new Error("Application 本地删除失败");
    return toApplicationTombstone(tombstone);
  }

  #active(id: string): LocalEntity {
    const normalized = id.trim();
    if (!normalized) throw new Error("applicationId 不能为空");
    const entity = this.store.getEntity("application", normalized);
    if (!entity || entity.operation === "delete") {
      throw new Error("这条投递已不存在");
    }
    return entity;
  }

  #finish(id: string): ApplicationRecord {
    this.trigger();
    const entity = this.store.getEntity("application", id);
    if (!entity) throw new Error("Application 本地写入失败");
    return toApplicationRecord(entity);
  }
}

function identityRequest(input: ApplicationCreateInput): Record<string, unknown> {
  const { idempotencyKey: _idempotencyKey, ...request } = input;
  return request;
}
