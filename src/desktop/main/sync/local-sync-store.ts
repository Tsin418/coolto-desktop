import { AsyncLocalStorage } from "node:async_hooks";
import { chmod, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { app } from "electron";

import type { SyncEntityType } from "../../../sync/types.js";
import { syncScopeKey } from "../../../privacy/local-scope.js";
import { initializeLocalSyncSchema } from "./local-sync-schema.js";
import type {
  EnqueueMutation,
  LocalEntity,
  LocalPayloadMerger,
  SyncIssue,
} from "./local-sync-types.js";
import { LocalEntityStore, type ReadableEntities } from "./local-entity-store.js";
import { LocalOutboxStore } from "./local-outbox-store.js";
import { LocalStoreTrimmer } from "./local-store-trimmer.js";
import { LocalRevisionStore } from "./local-revision-store.js";
import {
  LocalCreateIdentityStore,
  type LocalCreateIdentity,
} from "./local-create-identity-store.js";
import { SyncPayloadCodec } from "./payload-codec.js";
import { StagedWrites } from "./staged-writes.js";
import { withImmediateTransaction } from "./sqlite-transaction.js";
import { SyncKeyStore } from "./sync-key-store.js";
import { SyncRecoveryStore } from "./sync-recovery-store.js";
import { ReminderDeliveryStore } from "./reminder-delivery-store.js";
import { holdsEncryptedRows } from "./encrypted-rows.js";
import {
  assertOwnedSyncDirectoryTarget,
  removeSyncDirectory,
  SYNC_DATABASE_FILE,
} from "./sync-directory.js";

/** Everything the user keeps in Coolto, encrypted record by record in one database on this computer. */
export class LocalSyncStore {
  public readonly revisions: LocalRevisionStore;
  /** Call `schedule` once the experience history has read what older versions left. */
  public readonly trimmer: LocalStoreTrimmer;
  readonly #outbox: LocalOutboxStore;
  readonly #createIdentities: LocalCreateIdentityStore;
  readonly #entities: LocalEntityStore;
  readonly #recovery: SyncRecoveryStore;
  readonly #reminderDeliveries: ReminderDeliveryStore;
  readonly #staging = new AsyncLocalStorage<StagedWrites>();
  #turn: Promise<unknown> = Promise.resolve();

  private constructor(
    private readonly database: DatabaseSync,
    codec: SyncPayloadCodec,
    private readonly directory: string,
    private readonly mergeLocalPayload?: LocalPayloadMerger,
  ) {
    this.revisions = new LocalRevisionStore(database, codec);
    this.trimmer = new LocalStoreTrimmer(database, codec);
    this.#outbox = new LocalOutboxStore(database, codec);
    this.#createIdentities = new LocalCreateIdentityStore(database);
    this.#entities = new LocalEntityStore(database, codec);
    this.#recovery = new SyncRecoveryStore(database, codec, mergeLocalPayload);
    this.#reminderDeliveries = new ReminderDeliveryStore(database);
  }

  public static async open(
    apiBaseUrl: string,
    userId: string,
    mergeLocalPayloadFactory?: (
      database: DatabaseSync,
      ownerId: string,
    ) => LocalPayloadMerger,
  ): Promise<LocalSyncStore> {
    const directory = syncDirectory(apiBaseUrl, userId);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const databasePath = join(directory, SYNC_DATABASE_FILE);
    const database = new DatabaseSync(databasePath);
    try {
      await chmod(databasePath, 0o600);
      const key = await new SyncKeyStore(directory).loadOrCreate(() => holdsEncryptedRows(database));
      initializeLocalSyncSchema(database);
      const merger = mergeLocalPayloadFactory?.(database, userId);
      return new LocalSyncStore(database, new SyncPayloadCodec(key), directory, merger);
    } catch (error: unknown) {
      database.close();
      throw error;
    }

  }
  public close(): void {
    this.trimmer.close();
    this.database.close();
  }
  public async removeLocalDirectory(): Promise<void> {
    const root = join(app.getPath("userData"), "sync");
    await assertOwnedSyncDirectoryTarget(root, this.directory);
    await removeSyncDirectory(this.directory);
  }

  public enqueue(mutation: EnqueueMutation): string {
    const staged = this.#staged();
    if (staged) return staged.add(mutation);
    if (mutation.action === "delete") this.trimmer.schedule();
    return this.#outbox.enqueue(mutation);
  }

  public enqueueMany(mutations: readonly EnqueueMutation[]): string[] {
    const staged = this.#staged();
    if (staged) return mutations.map((mutation) => staged.add(mutation));
    if (mutations.some((mutation) => mutation.action === "delete")) this.trimmer.schedule();
    return this.#outbox.enqueueMany(mutations);
  }

  /**
   * Everything `work` writes is saved in one transaction when it is done, or nothing of it. Two such
   * works take turns: what the second one checks before it writes includes all of the first.
   */
  public atomically<T>(work: () => Promise<T>): Promise<T> {
    if (this.#staged()) return work();
    const run = this.#turn.then(() => this.#inOneGo(work));
    this.#turn = run.catch(() => undefined);
    return run;
  }

  async #inOneGo<T>(work: () => Promise<T>): Promise<T> {
    const staged = new StagedWrites((type, id) => this.#entities.get(type, id));
    let result: T;
    try { result = await this.#staging.run(staged, work); } finally { staged.open = false; }
    staged.assertUntouched();
    if (staged.mutations.length > 0) this.enqueueMany(staged.mutations);
    return result;
  }

  /**
   * For what is checked and written at once, with no other write in between; it comes after what is
   * being saved `atomically` now, so it must not be called from there.
   */
  public inTurn<T>(work: () => T): Promise<T> {
    const run = this.#turn.then(work);
    this.#turn = run.catch(() => undefined);
    return run;
  }

  /** What the `atomically` in progress is about to change; nothing outside of one. */
  public pendingChanges() { return this.#staged()?.changes() ?? []; }

  public resolveCreateIdentity(
    entityType: SyncEntityType,
    idempotencyKey: string,
    request: unknown,
  ): LocalCreateIdentity {
    return this.#createIdentities.resolve(entityType, idempotencyKey, request);
  }

  public getEntity(
    entityType: SyncEntityType,
    entityId: string,
  ): LocalEntity | undefined {
    return this.#staged()?.get(entityType, entityId) ?? this.#entities.get(entityType, entityId);
  }
  public getEntityOrBlank(entityType: SyncEntityType, entityId: string): LocalEntity | undefined {
    return this.#staged()?.get(entityType, entityId) ?? this.#entities.getOrBlank(entityType, entityId);
  }

  public listEntities(entityType: SyncEntityType): LocalEntity[] {
    const saved = this.#entities.list(entityType);
    return this.#staged()?.over(entityType, saved) ?? saved;
  }

  public listReadableEntities(entityType: SyncEntityType): ReadableEntities {
    const { entities, damaged } = this.#entities.listReadable(entityType);
    return { entities: this.#staged()?.over(entityType, entities) ?? entities, damaged };
  }
  public liveEntityIds(entityType: SyncEntityType): ReadonlySet<string> {
    if (!this.#staged()) return this.#entities.liveIds(entityType);
    return new Set(this.listReadableEntities(entityType).entities
      .filter(({ operation }) => operation !== "delete").map(({ entityId }) => entityId));
  }
  public listSyncIssueIds(entityType: SyncEntityType): string[] { return this.#entities.issueIds(entityType); }

  public getSyncIssue(entityType: SyncEntityType, entityId: string): SyncIssue | undefined {
    return this.#recovery.get(entityType, entityId);
  }

  public acceptServer(entityType: SyncEntityType, entityId: string): void {
    this.#recovery.acceptServer(entityType, entityId);
  }

  public replaceBlocked(mutation: EnqueueMutation): void {
    this.#recovery.replaceBlocked(mutation);
  }

  public saveBlockedAsNew(
    sourceType: SyncEntityType,
    sourceId: string,
    mutation: EnqueueMutation,
  ): void {
    this.#recovery.saveBlockedAsNew(sourceType, sourceId, mutation);
  }

  public hasReminderDelivery(reminderId: string, remindAt: string): boolean {
    return this.#reminderDeliveries.has(reminderId, remindAt);
  }

  public recordReminderDelivery(
    reminderId: string,
    remindAt: string,
    deliveredAt: string,
  ): void {
    this.#reminderDeliveries.record(reminderId, remindAt, deliveredAt);
  }

  /** Interviews the user wants no automatic reminders for. */
  public mutedInterviews(): string[] { return this.#reminderDeliveries.muted(); }

  public muteInterview(interviewId: string, muted: boolean): void {
    this.#reminderDeliveries.setMuted(interviewId, muted, new Date().toISOString());
  }

  #staged(): StagedWrites | undefined {
    const staged = this.#staging.getStore();
    return staged?.open ? staged : undefined;
  }

  public purgeLocal(): void {
    withImmediateTransaction(this.database, () => {
      this.database.exec(`
        DELETE FROM sync_entities;
        DELETE FROM local_outbox;
        DELETE FROM local_create_identities;
        DELETE FROM sync_conflicts;
        DELETE FROM entity_revisions;
        DELETE FROM sync_failures;
        DELETE FROM reminder_delivery_receipts;
        DELETE FROM sync_state;
      `);
      this.mergeLocalPayload?.clear?.();
    });
    this.#entities.forget();
  }
}

function syncDirectory(apiBaseUrl: string, userId: string): string {
  return join(app.getPath("userData"), "sync", syncScopeKey(apiBaseUrl, userId));
}
