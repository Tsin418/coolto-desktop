import type {
  JdCreateInput,
  JdReader,
  JdRecord,
  JdSearchOptions,
  JdSearchResult,
  JdWriter,
} from "../../../api/types.js";
import type { DeliveryCorrections } from "../../../apply/apply-types.js";
import type { JdFormInput } from "../../../jd/library-types.js";
import type { LocalEntity } from "../sync/local-sync-types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { liveEntities, readEach } from "../sync/readable-records.js";
import { createUuidV7 } from "../../../sync/uuid-v7.js";
import {
  assignRequirements,
  buildLocalJd,
  filterJds,
  toJdRecord,
  toJdWritePayload,
} from "./jd-sync-mapping.js";
import { changedJdPayload, jdWritePayload, mergeJdRequirements } from "./jd-change-mapping.js";
import { JdProposalService } from "./jd-proposal-service.js";

/**
 * Local-first store for job descriptions. Reads come from the local projection;
 * writes enqueue into the Outbox and are pushed by the sync worker. Requirement
 * IDs are assigned once at create time and stay stable across sync.
 */
export class JdSyncStore implements JdReader, JdWriter {
  /** Changes a person makes in the job library, each prepared and then confirmed. */
  public readonly proposals: JdProposalService;

  public constructor(
    private readonly store: LocalSyncStore,
    private readonly trigger: () => void,
  ) {
    this.proposals = new JdProposalService(store, this);
  }

  public async listJds(
    options: JdSearchOptions = {},
    _signal?: AbortSignal,
  ): Promise<JdSearchResult> {
    const all = this.#activeJds();
    const { items, nextCursor } = filterJds(all, options);
    return { items, nextCursor };
  }

  /** Every job that was not deleted; nothing while one cannot be read, as it would look deleted. */
  public savedJobIds(): ReadonlySet<string> | undefined {
    const { entities, damaged } = this.store.listReadableEntities("job_description");
    if (damaged.length > 0) return undefined;
    return new Set(entities.filter(({ operation }) => operation !== "delete").map(({ entityId }) => entityId));
  }

  public async getJd(jdId: string, _signal?: AbortSignal): Promise<JdRecord> {
    const normalizedId = jdId.trim();
    if (!normalizedId) throw new Error("jdId 不能为空");
    const entity = this.store.getEntity("job_description", normalizedId);
    if (!entity || entity.operation === "delete") {
      throw new Error(`JD ${normalizedId} 不存在`);
    }
    return toJdRecord(entity);
  }

  public async createJd(
    input: JdCreateInput,
    _signal?: AbortSignal,
  ): Promise<JdRecord> {
    const identity = input.idempotencyKey
      ? this.store.resolveCreateIdentity(
          "job_description",
          input.idempotencyKey,
          idempotencyRequest(input),
        )
      : { entityId: createUuidV7(), operationId: createUuidV7() };
    const existing = this.store.getEntity("job_description", identity.entityId);
    if (existing?.operation === "delete") throw new Error("这张卡片保存过的内容已被删除，请重新添加");
    if (existing) return toJdRecord(existing);
    const id = identity.entityId;
    const now = new Date().toISOString();
    const requirements = assignRequirements(input.requirements);
    const localPayload = buildLocalJd(id, input, requirements, now);
    this.store.enqueue({
      operationId: identity.operationId,
      entityType: "job_description",
      entityId: id,
      action: "create",
      expectedVersion: null,
      payload: toJdWritePayload(input, requirements),
      localPayload,
    });
    this.trigger();
    const entity = this.store.getEntity("job_description", id);
    if (!entity) throw new Error("JD 本地写入失败");
    return toJdRecord(entity);
  }

  /** Requirement lines that were kept keep their IDs. */
  public updateJd(jdId: string, input: JdFormInput, operationId: string): JdRecord {
    const entity = this.#required(jdId);
    const requirements = mergeJdRequirements(toJdRecord(entity).requirements, input);
    const now = new Date().toISOString();
    return this.#write(entity, changedJdPayload(entity.payload, input, requirements, now), operationId);
  }

  public setJdStatus(jdId: string, status: "active" | "archived", operationId: string): JdRecord {
    const entity = this.#required(jdId);
    return this.#write(entity, { ...entity.payload, status }, operationId);
  }

  /** The posting stays as it is, so nothing made from it is out of date. */
  public setJdDelivery(jdId: string, delivery: DeliveryCorrections, operationId: string): JdRecord {
    const entity = this.#required(jdId);
    return this.#write(entity, { ...entity.payload, delivery }, operationId);
  }

  public deleteJd(jdId: string, operationId: string): void {
    const entity = this.#required(jdId);
    this.store.enqueue({
      operationId, entityType: "job_description", entityId: jdId, action: "delete",
      expectedVersion: entity.entityVersion, payload: {}, localPayload: entity.payload,
    });
    this.trigger();
  }

  #write(entity: LocalEntity, localPayload: Record<string, unknown>, operationId: string): JdRecord {
    this.store.enqueue({
      operationId, entityType: "job_description", entityId: entity.entityId, action: "update",
      expectedVersion: entity.entityVersion, payload: jdWritePayload(localPayload), localPayload,
    });
    this.trigger();
    return toJdRecord(this.#required(entity.entityId));
  }

  #required(jdId: string): LocalEntity {
    const entity = this.store.getEntity("job_description", jdId);
    if (!entity || entity.operation === "delete") throw new Error(`JD ${jdId} 不存在`);
    return entity;
  }

  #activeJds(): JdRecord[] {
    return readEach(liveEntities(this.store, "job_description"), toJdRecord);
  }
}

function idempotencyRequest(input: JdCreateInput): Record<string, unknown> {
  return {
    title: input.title,
    rawText: input.rawText,
    company: input.company ?? null,
    targetRole: input.targetRole ?? null,
    sourceKind: input.sourceKind ?? "pasted",
    sourceUrl: input.sourceUrl ?? null,
    ...(input.location ? { location: input.location } : {}),
    requirements: input.requirements ?? [],
  };
}
