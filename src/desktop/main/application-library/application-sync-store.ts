import { createUuidV7 } from "../../../sync/uuid-v7.js";
import { assertApplicationTransition } from "../../../tracker/application-status.js";
import { APPLICATION_GONE } from "../../../tracker/types.js";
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
import { historyMutations } from "./application-history.js";
import { newJobMutation, type NewApplicationJob } from "./application-new-job.js";
import { applicationDeleteMutations } from "./application-delete-cascade.js";
import { companionJob, restoreMutations } from "./application-delete-undo.js";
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
> & Partial<Pick<LocalSyncStore, "atomically">>;

/** Local-first Application aggregate store. Child Tracker entities stay separate, but go with its delete. */
export class ApplicationSyncStore {
  public readonly assets: ApplicationAssets;
  /** What the deletes of this run took away, so each can be taken back until the app closes. */
  readonly #removed = new Map<string, LocalEntity[]>();

  public constructor(
    private readonly store: ApplicationStorage,
    private readonly trigger: () => void,
    resumeFiles?: ApplicationFileReader,
  ) {
    this.assets = new ApplicationAssets(store, resumeFiles);
  }

  /** Saves all that `work` writes, in any store of this account, or nothing; see LocalSyncStore. */
  public async atomically<T>(work: () => Promise<T>): Promise<T> {
    const result = await (this.store.atomically?.(work) ?? work());
    // The pages may have read while nothing was saved yet.
    this.trigger();
    return result;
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

  /** False once it is deleted; one that is there but cannot be read still counts. */
  public exists(id: string): boolean {
    const entity = this.store.getEntity("application", id);
    return entity !== undefined && entity.operation !== "delete";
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
      payload: { ...toApplicationCreatePayload(input, snapshots), ...offered(input) },
      localPayload: assertReadable({ ...buildLocalApplication(identity.entityId, input, snapshots, now), ...offered(input) }),
      createdAt: now,
    };
    const writes = [...job ? [newJobMutation(job, now)] : [], creation];
    if (input.history) {
      const created = { entityType: creation.entityType, entityId: identity.entityId, entityVersion: 0,
        localVersion: 1, syncStatus: "pending" as const, operation: "upsert" as const, changedAt: now,
        payload: creation.localPayload! };
      writes.push(...historyMutations(created, input.history, input.appliedAt ?? null, now));
    }
    if (writes.length > 1) this.store.enqueueMany(writes);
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
      localPayload: assertReadable(buildUpdatedApplication(current, input, snapshots, now)),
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

  /** The job a delete would take along; only one that is still bare, see `companionJob`. */
  public jobGoingWith(id: string, brought?: string): { id: string; title: string; company: string } | undefined {
    const job = companionJob(this.store, this.#active(id), brought);
    return job && { id: job.entityId, title: String(job.payload.title), company: String(job.payload.company ?? "") };
  }

  /** `withJob`: the job the user was told about; it stays when it is no longer bare. */
  public async deleteApplication(
    id: string,
    operationId = createUuidV7(),
    withJob?: string,
  ): Promise<ApplicationTombstone> {
    const entity = this.#active(id);
    const now = new Date().toISOString();
    const found = withJob ? companionJob(this.store, entity, withJob) : undefined;
    const job = found?.entityId === withJob ? found : undefined;
    // Its interviews, notes, reminders and status history are deleted in the same transaction.
    const mutations = applicationDeleteMutations(this.store, entity, operationId, now, job);
    const before = mutations.map((item) => this.store.getEntity(item.entityType, item.entityId)!);
    this.store.enqueueMany(mutations);
    this.#removed.set(entity.entityId, before);
    this.trigger();
    const tombstone = this.store.getEntity("application", entity.entityId);
    if (!tombstone) throw new Error("Application 本地删除失败");
    return toApplicationTombstone(tombstone);
  }

  /** Takes back a delete of this run: the application, its records and the job that went with it. */
  public async restoreApplication(id: string): Promise<ApplicationRecord> {
    const removed = this.#removed.get(id);
    if (!removed) throw new Error("这次删除已经不能撤销了");
    this.store.enqueueMany(restoreMutations(this.store, removed, new Date().toISOString()));
    this.#removed.delete(id);
    return this.#finish(id);
  }

  #active(id: string): LocalEntity {
    const normalized = id.trim();
    if (!normalized) throw new Error("applicationId 不能为空");
    const entity = this.store.getEntity("application", normalized);
    if (!entity || entity.operation === "delete") {
      throw new Error(APPLICATION_GONE);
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

/** A record the list could not read back would be saved and then be gone for the user. */
function assertReadable(payload: Record<string, unknown>): Record<string, unknown> {
  try {
    toApplicationRecord({ payload, entityVersion: 1 } as unknown as LocalEntity);
  } catch {
    throw new Error("投递信息不完整或格式不对，请检查后再保存");
  }
  return payload;
}

function identityRequest(input: ApplicationCreateInput): Record<string, unknown> {
  const { idempotencyKey: _idempotencyKey, ...request } = input;
  return request;
}

/** An Offer that a table already told of. */
function offered({ history }: ApplicationCreateInput): Record<string, unknown> {
  return history?.offer ? { offer: history.offer } : {};
}
