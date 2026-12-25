import type { SyncEntityType } from "../../../sync/types.js";
import type { LocalEntity, EnqueueMutation } from "./local-sync-types.js";

type Read = (entityType: SyncEntityType, entityId: string) => LocalEntity | undefined;

/** Writes held back until all of them are there, and read as if they were saved already. */
export class StagedWrites {
  /** A closed stage takes and shows nothing: work that outlives it goes to the database. */
  public open = true;
  public readonly mutations: EnqueueMutation[] = [];
  readonly #records = new Map<string, { entity: LocalEntity; base: number }>();

  public constructor(private readonly saved: Read) {}

  public add(mutation: EnqueueMutation): string {
    const { entityType, entityId } = mutation;
    const key = `${entityType}\n${entityId}`;
    const staged = this.#records.get(key);
    const before = staged?.entity ?? this.saved(entityType, entityId);
    this.mutations.push(mutation);
    this.#records.set(key, {
      base: staged?.base ?? before?.localVersion ?? 0,
      entity: {
        entityType, entityId, entityVersion: before?.entityVersion ?? mutation.expectedVersion ?? 0,
        localVersion: (before?.localVersion ?? 0) + 1, syncStatus: "pending",
        operation: mutation.action === "delete" ? "delete" : "upsert",
        changedAt: mutation.createdAt ?? new Date().toISOString(),
        payload: structuredClone(mutation.localPayload ?? mutation.payload) as Record<string, unknown>,
        lastServerOperation: before?.lastServerOperation ?? null,
        lastServerPayload: before?.lastServerPayload ?? null, lastErrorCode: null,
      },
    });
    return mutation.operationId;
  }

  public get(entityType: SyncEntityType, entityId: string): LocalEntity | undefined {
    const staged = this.#records.get(`${entityType}\n${entityId}`);
    return staged && structuredClone(staged.entity);
  }

  /** The saved records of one kind with the staged ones in their places. */
  public over(entityType: SyncEntityType, saved: LocalEntity[]): LocalEntity[] {
    const staged = [...this.#records.values()].map(({ entity }) => entity).filter((item) => item.entityType === entityType);
    if (staged.length === 0) return saved;
    const ids = new Set(staged.map((item) => item.entityId));
    return [...staged.map((item) => structuredClone(item)), ...saved.filter((item) => !ids.has(item.entityId))];
  }

  /** Each record that is written here: as it is saved now, and as it will be. */
  public changes(): { before: LocalEntity | undefined; after: LocalEntity }[] {
    return [...this.#records.values()].map(({ entity }) =>
      ({ before: this.saved(entity.entityType, entity.entityId), after: structuredClone(entity) }));
  }

  /** Throws when somebody else wrote one of these records meanwhile. */
  public assertUntouched(): void {
    for (const { entity, base } of this.#records.values()) {
      if ((this.saved(entity.entityType, entity.entityId)?.localVersion ?? 0) !== base) {
        throw new Error("投递记录已变化，请重新检查后再确认");
      }
    }
  }
}
