import type { DatabaseSync } from "node:sqlite";

import { canonicalJson } from "./canonical-json.js";
import type {
  OutboxRow,
  EnqueueMutation,
} from "./local-sync-types.js";
import { DIGEST_VERSION, type SyncPayloadCodec } from "./payload-codec.js";
import { withImmediateTransaction } from "./sqlite-transaction.js";

/**
 * Writes a change to its record and notes the operation. Nothing sends the operations anywhere:
 * they make a repeated write harmless, and those that a server refused in older versions say what
 * the user did where a save problem is still open. A digest is enough to recognize a repeated
 * write, so the content itself is only in the record and is gone when that is deleted.
 */
export class LocalOutboxStore {
  public constructor(
    private readonly database: DatabaseSync,
    private readonly codec: SyncPayloadCodec,
  ) {}

  public enqueue(mutation: EnqueueMutation): string {
    return withImmediateTransaction(this.database, () => this.#enqueue(mutation));
  }

  public enqueueMany(mutations: readonly EnqueueMutation[]): string[] {
    return withImmediateTransaction(this.database,
      () => mutations.map((mutation) => this.#enqueue(mutation)));
  }

  #enqueue(mutation: EnqueueMutation): string {
    const existing = this.#find(mutation.operationId);
    if (existing) {
      this.#assertSame(existing, mutation);
      return existing.operation_id;
    }
    const createdAt = mutation.createdAt ?? new Date().toISOString();
    this.database
      .prepare(`
        INSERT INTO local_outbox (
          operation_id, entity_type, entity_id, action, expected_version,
          payload, status, created_at, next_attempt_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)
      `)
      .run(
        mutation.operationId,
        mutation.entityType,
        mutation.entityId,
        mutation.action,
        mutation.expectedVersion,
        this.codec.digest(mutation.payload),
        createdAt,
        createdAt,
      );
    this.database
      .prepare(`
        INSERT INTO sync_entities (
          entity_type, entity_id, entity_version, local_version,
          sync_status, operation, changed_at, payload
        ) VALUES (?, ?, ?, 1, 'pending', ?, ?, ?)
        ON CONFLICT (entity_type, entity_id) DO UPDATE SET
          local_version = sync_entities.local_version + 1,
          sync_status = 'pending',
          last_error_code = NULL,
          operation = excluded.operation,
          changed_at = excluded.changed_at,
          payload = excluded.payload
      `)
      .run(
        mutation.entityType,
        mutation.entityId,
        mutation.expectedVersion ?? 0,
        mutation.action === "delete" ? "delete" : "upsert",
        createdAt,
        this.codec.encode(mutation.localPayload ?? mutation.payload),
      );
    return mutation.operationId;
  }

  #find(operationId: string): OutboxRow | undefined {
    return this.database
      .prepare(`
        SELECT operation_id, entity_type, entity_id, action, expected_version,
               payload, created_at, attempt_count, next_attempt_at
        FROM local_outbox WHERE operation_id = ?
      `)
      .get(operationId) as OutboxRow | undefined;
  }

  #assertSame(row: OutboxRow, mutation: EnqueueMutation): void {
    // Older versions kept the content; LocalStoreTrimmer turns what they left into digests.
    const same = row.payload[0] === DIGEST_VERSION
      ? this.codec.digest(mutation.payload).equals(row.payload)
      : canonicalJson(this.codec.decode(row.payload)) === canonicalJson(mutation.payload);
    if (
      !same ||
      row.entity_type !== mutation.entityType ||
      row.entity_id !== mutation.entityId ||
      row.action !== mutation.action ||
      row.expected_version !== mutation.expectedVersion
    ) {
      throw new Error("operationId 已被另一条本地同步操作使用");
    }
  }
}
