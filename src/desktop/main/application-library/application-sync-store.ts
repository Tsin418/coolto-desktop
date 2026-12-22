import { createUuidV7 } from "../../../sync/uuid-v7.js";
import { canTransitionApplication } from "../../../tracker/application-status.js";
import type {
  ApplicationCreateInput,
  ApplicationListOptions,
  ApplicationListResult,
  ApplicationRecord,
  ApplicationReferenceOption,
  ApplicationReferenceOptions,
  ApplicationResumeOption,
  ApplicationTombstone,
  ApplicationTransitionInput,
  ApplicationUpdateInput,
} from "../../../tracker/types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import type { LocalEntity } from "../sync/local-sync-types.js";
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
  type ApplicationSnapshots,
  toApplicationCreatePayload,
  toApplicationUpdatePayload,
} from "./application-sync-mapping.js";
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
  public constructor(
    private readonly store: ApplicationStorage,
    private readonly trigger: () => void,
    private readonly initialSync: () => Promise<void>,
  ) {}

  public async listApplications(
    options: ApplicationListOptions = {},
  ): Promise<ApplicationListResult> {
    await this.initialSync();
    const applications = this.store
      .listEntities("application")
      .filter((entity) => entity.operation !== "delete")
      .map(toApplicationRecord);
    const { items, nextCursor } = filterApplications(applications, options);
    return { items, nextCursor };
  }

  public async getApplication(id: string): Promise<ApplicationRecord> {
    await this.initialSync();
    return toApplicationRecord(this.#active(id));
  }

  public async listReferenceOptions(): Promise<ApplicationReferenceOptions> {
    await this.initialSync();
    return {
      jds: this.#referenceOptions("job_description"),
      resumes: this.#referenceOptions("resume").map((option) => this.#withTargetJd(option)),
    };
  }

  public async createApplication(
    input: ApplicationCreateInput,
  ): Promise<ApplicationRecord> {
    await this.initialSync();
    const snapshots = this.#createSnapshots(input);
    const request = identityRequest(input);
    const identity = input.idempotencyKey
      ? this.store.resolveCreateIdentity("application", input.idempotencyKey, request)
      : { entityId: createUuidV7(), operationId: createUuidV7() };
    const existing = this.store.getEntity("application", identity.entityId);
    if (existing && existing.operation !== "delete") return toApplicationRecord(existing);
    const now = new Date().toISOString();
    this.store.enqueue({
      operationId: identity.operationId,
      entityType: "application",
      entityId: identity.entityId,
      action: "create",
      expectedVersion: null,
      payload: toApplicationCreatePayload(input, snapshots),
      localPayload: buildLocalApplication(identity.entityId, input, snapshots, now),
      createdAt: now,
    });
    return this.#finish(identity.entityId);
  }

  public async updateApplication(
    id: string,
    input: ApplicationUpdateInput,
    operationId = createUuidV7(),
  ): Promise<ApplicationRecord> {
    await this.initialSync();
    const entity = this.#active(id);
    const current = toApplicationRecord(entity);
    const snapshots = this.#updateSnapshots(current, input);
    const now = new Date().toISOString();
    this.store.enqueue({
      operationId,
      entityType: "application",
      entityId: entity.entityId,
      action: "update",
      expectedVersion: entity.entityVersion,
      payload: toApplicationUpdatePayload(input),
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
    await this.initialSync();
    const entity = this.#active(id);
    const current = toApplicationRecord(entity);
    if (isRecordedTransition(this.store, current.id, input, operationId)) return current;
    if (!canTransitionApplication(current.status, input.toStatus)) {
      throw new Error(`非法投递状态迁移：${current.status} → ${input.toStatus}`);
    }
    enqueueStatusTransition(this.store, entity, current, input, operationId);
    return this.#finish(entity.entityId);
  }

  public async deleteApplication(
    id: string,
    operationId = createUuidV7(),
  ): Promise<ApplicationTombstone> {
    await this.initialSync();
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
      throw new Error(`Application ${normalized} 不存在`);
    }
    return entity;
  }

  #finish(id: string): ApplicationRecord {
    this.trigger();
    const entity = this.store.getEntity("application", id);
    if (!entity) throw new Error("Application 本地写入失败");
    return toApplicationRecord(entity);
  }

  #createSnapshots(input: ApplicationCreateInput): ApplicationSnapshots {
    return {
      jdTitle: this.#assetTitle("job_description", input.jdId, input.jdTitleSnapshot),
      resumeTitle: this.#assetTitle("resume", input.resumeId, input.resumeTitleSnapshot),
      resumeContentHash: input.resumeContentHashSnapshot
        ?? this.#resumeContentHash(input.resumeId),
    };
  }

  #updateSnapshots(
    current: ApplicationRecord,
    input: ApplicationUpdateInput,
  ): ApplicationSnapshots {
    return {
      jdTitle: input.jdId === current.jdId
        ? current.jdTitleSnapshot
        : this.#assetTitle("job_description", input.jdId, null),
      resumeTitle: input.resumeId === current.resumeId
        ? current.resumeTitleSnapshot
        : this.#assetTitle("resume", input.resumeId, null),
      resumeContentHash: input.resumeId === current.resumeId
        ? current.resumeContentHashSnapshot
        : input.resumeContentHashSnapshot ?? this.#resumeContentHash(input.resumeId),
    };
  }

  #assetTitle(
    entityType: "job_description" | "resume",
    id: string | null | undefined,
    fallback: string | null | undefined,
  ): string | null {
    if (!id) return fallback?.trim() || null;
    const entity = this.store.getEntity(entityType, id);
    if (!entity || entity.operation === "delete") throw new Error(`引用资产 ${id} 不存在`);
    const title = entity.payload.title;
    if (typeof title !== "string" || !title.trim()) throw new Error(`引用资产 ${id} 缺少标题`);
    return title;
  }

  #referenceOptions(
    entityType: "job_description" | "resume",
  ): ApplicationReferenceOptions["jds"] {
    return this.store
      .listEntities(entityType)
      .filter((entity) => entity.operation !== "delete")
      .flatMap((entity) => {
        const title = entity.payload.title;
        return typeof title === "string" && title.trim()
          ? [{ id: entity.entityId, title }]
          : [];
      })
      .sort((left, right) => left.title.localeCompare(right.title, "zh-CN"));
  }

  #withTargetJd(option: ApplicationReferenceOption): ApplicationResumeOption {
    const jdId = this.store.getEntity("resume", option.id)?.payload.jdId;
    if (typeof jdId !== "string" || !jdId) return option;
    const jd = this.store.getEntity("job_description", jdId);
    const title = jd?.operation === "delete" ? undefined : jd?.payload.title;
    return { ...option, targetJdTitle: typeof title === "string" ? title : null };
  }

  #resumeContentHash(id: string | null | undefined): string | null {
    if (!id) return null;
    const entity = this.store.getEntity("resume", id);
    const hash = entity?.payload.contentHash;
    if (entity?.operation === "delete" || typeof hash !== "string") {
      throw new Error(`Resume ${id} 缺少内容指纹`);
    }
    return hash;
  }
}

function identityRequest(input: ApplicationCreateInput): Record<string, unknown> {
  const { idempotencyKey: _idempotencyKey, ...request } = input;
  return request;
}
