import type { DatabaseSync } from "node:sqlite";

import { DIGEST_VERSION, type SyncPayloadCodec } from "./payload-codec.js";
import { withImmediateTransaction } from "./sqlite-transaction.js";

/** Small enough that the window does not notice one step. */
const ROWS_PER_STEP = 100;
/** Rewriting the file is worth it once for what older versions left, not after every deletion. */
const WORTH_SHRINKING_BYTES = 1024 * 1024;
const FIRST_STEP_MS = 5_000;
const NEXT_STEP_MS = 20;
/** The user still has to choose between the two sides of such a record. */
const OPEN_PROBLEM = "SELECT entity_type, entity_id FROM sync_entities WHERE sync_status IN ('conflict', 'failed')";

interface OutboxContent { rowid: number; payload: Uint8Array }

/**
 * Removes content nobody reads any more: what earlier versions kept with every operation, and what
 * a deleted record still held. Works in small transactions, so a kill between two leaves a complete
 * database and the next start goes on. Never touched: a record with an open save problem, whose two
 * sides the user still has to choose from, and operations the experience history was not read from yet.
 */
export class LocalStoreTrimmer {
  #timer: ReturnType<typeof setTimeout> | undefined;
  #closed = false;
  /** Pages freed by older versions were not overwritten, so they still hold what was in them. */
  #foundOldContent = false;

  public constructor(
    private readonly database: DatabaseSync,
    private readonly codec: SyncPayloadCodec,
  ) {}

  /** Starts in the background, after the pages had time to open. */
  public schedule(delay = FIRST_STEP_MS): void {
    if (this.#closed || this.#timer) return;
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      // A locked database or a full disk: nothing is lost, the next start tries again.
      try { if (this.step()) this.schedule(NEXT_STEP_MS); else this.shrink(); } catch { /* see above */ }
    }, delay);
    this.#timer.unref?.();
  }

  public close(): void {
    this.#closed = true;
    clearTimeout(this.#timer);
  }

  /** One transaction; true while there may be more to do. */
  public step(rows = ROWS_PER_STEP): boolean {
    return withImmediateTransaction(this.database, () => {
      const operations = this.#trimOperations(rows);
      if (operations > 0) this.#foundOldContent = true;
      return operations + this.#emptyDeleted(rows) + this.#dropClosedConflicts() > 0;
    });
  }

  /** Overwrites what the write-ahead log and the free pages still hold of it. */
  public shrink(): void {
    const { free } = this.database.prepare(`
      SELECT freelist_count * page_size AS free FROM pragma_freelist_count, pragma_page_size
    `).get() as { free: number };
    if (this.#foundOldContent || free > WORTH_SHRINKING_BYTES) this.database.exec("VACUUM");
    this.#foundOldContent = false;
    this.database.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  }

  #trimOperations(rows: number): number {
    const found = this.database.prepare(`
      SELECT rowid, payload FROM local_outbox
      WHERE substr(payload, 1, 1) <> ?1 AND (entity_type, entity_id) NOT IN (${OPEN_PROBLEM}) AND (
        entity_type <> 'experience' OR EXISTS (
          SELECT 1 FROM entity_revision_seeds WHERE entity_type = 'experience'
        )
      ) LIMIT ?2
    `).all(Buffer.from([DIGEST_VERSION]), rows) as unknown as OutboxContent[];
    const update = this.database.prepare("UPDATE local_outbox SET payload = ? WHERE rowid = ?");
    for (const { rowid, payload } of found) update.run(this.#digest(payload), rowid);
    return found.length;
  }

  #digest(payload: Uint8Array): Buffer {
    // One that cannot be read matches no write any more; it only has to stop being content.
    try { return this.codec.digest(this.codec.decode(payload)); } catch { return Buffer.from([DIGEST_VERSION]); }
  }

  /** A later write already settled these. */
  #dropClosedConflicts(): number {
    return Number(this.database.prepare(
      `DELETE FROM sync_conflicts WHERE (entity_type, entity_id) NOT IN (${OPEN_PROBLEM})`,
    ).run().changes);
  }

  #emptyDeleted(rows: number): number {
    const empty = this.codec.encode({});
    // Only "{}" encrypts to this length.
    return Number(this.database.prepare(`
      UPDATE sync_entities SET payload = ?1, last_server_payload = NULL WHERE rowid IN (
        SELECT rowid FROM sync_entities
        WHERE operation = 'delete' AND sync_status NOT IN ('conflict', 'failed')
          AND (length(payload) <> ?2 OR last_server_payload IS NOT NULL) LIMIT ?3
      )
    `).run(empty, empty.byteLength, rows).changes);
  }
}
