import type { DatabaseSync } from "node:sqlite";

import type { SyncAction, SyncEntityType } from "../../../sync/types.js";
import type { SyncPayloadCodec } from "./payload-codec.js";
import { withImmediateTransaction } from "./sqlite-transaction.js";

export interface StoredRevision {
  entityId: string;
  revisionId: string;
  createdAt: string;
  payload: Record<string, unknown>;
}

/** One write of an entity as it was made, oldest first. */
export interface PastWrite {
  entityId: string;
  action: SyncAction;
  createdAt: string;
  payload: Record<string, unknown>;
}

interface RevisionRow {
  entity_id: string;
  revision_id: string;
  created_at: string;
  payload: Uint8Array;
}

/**
 * Replaced versions of an entity, encrypted like the entity itself. What counts as a version and
 * how many are worth keeping is decided by the library that owns the entity type.
 */
export class LocalRevisionStore {
  public constructor(
    private readonly database: DatabaseSync,
    private readonly codec: SyncPayloadCodec,
  ) {}

  /** Adds versions in the given order, then drops the oldest ones of each entity beyond `keep`. */
  public add(entityType: SyncEntityType, revisions: readonly StoredRevision[], keep: number): void {
    if (revisions.length) withImmediateTransaction(this.database, () => this.#add(entityType, revisions, keep));
  }

  /**
   * Runs once per entity type and database: turns the writes made before versions were kept into
   * versions. The marker is written with them, so a crash repeats all of it or nothing.
   */
  public seedOnce(
    entityType: SyncEntityType,
    keep: number,
    read: (writes: PastWrite[]) => readonly StoredRevision[],
  ): void {
    const seeded = this.database
      .prepare("SELECT 1 FROM entity_revision_seeds WHERE entity_type = ?").get(entityType);
    if (seeded) return;
    withImmediateTransaction(this.database, () => {
      this.#add(entityType, read(this.#pastWrites(entityType)), keep);
      this.database.prepare("INSERT INTO entity_revision_seeds (entity_type, seeded_at) VALUES (?, ?)")
        .run(entityType, new Date().toISOString());
    });
  }

  /** Newest first. */
  public list(entityType: SyncEntityType, entityId: string): StoredRevision[] {
    return (this.database.prepare(`
      SELECT entity_id, revision_id, created_at, payload FROM entity_revisions
      WHERE entity_type = ? AND entity_id = ? ORDER BY rowid DESC
    `).all(entityType, entityId) as unknown as RevisionRow[]).flatMap((row) => readable(() => this.#map(row)));
  }

  public remove(entityType: SyncEntityType, entityId: string): void {
    this.database.prepare("DELETE FROM entity_revisions WHERE entity_type = ? AND entity_id = ?")
      .run(entityType, entityId);
  }

  /** Versions whose entity is gone, for example after a crash between deleting the two. */
  public removeOrphans(entityType: SyncEntityType): void {
    this.database.prepare(`
      DELETE FROM entity_revisions WHERE entity_type = ? AND NOT EXISTS (
        SELECT 1 FROM sync_entities AS entity
        WHERE entity.entity_type = entity_revisions.entity_type
          AND entity.entity_id = entity_revisions.entity_id AND entity.operation <> 'delete'
      )
    `).run(entityType);
  }

  #add(entityType: SyncEntityType, revisions: readonly StoredRevision[], keep: number): void {
    const insert = this.database.prepare(`
      INSERT OR IGNORE INTO entity_revisions (entity_type, entity_id, revision_id, created_at, payload)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const { entityId, revisionId, createdAt, payload } of revisions) {
      insert.run(entityType, entityId, revisionId, createdAt, this.codec.encode(payload));
    }
    const prune = this.database.prepare(`
      DELETE FROM entity_revisions WHERE entity_type = ?1 AND entity_id = ?2 AND rowid NOT IN (
        SELECT rowid FROM entity_revisions
        WHERE entity_type = ?1 AND entity_id = ?2 ORDER BY rowid DESC LIMIT ?3
      )
    `);
    for (const entityId of new Set(revisions.map((revision) => revision.entityId))) {
      prune.run(entityType, entityId, keep);
    }
  }

  #pastWrites(entityType: SyncEntityType): PastWrite[] {
    return (this.database.prepare(`
      SELECT entity_id, action, created_at, payload FROM local_outbox
      WHERE entity_type = ? ORDER BY rowid
    `).all(entityType) as unknown as Array<Omit<RevisionRow, "revision_id"> & { action: SyncAction }>)
      .flatMap((row) => readable(() => ({
        entityId: row.entity_id, action: row.action, createdAt: row.created_at,
        payload: this.codec.decode<Record<string, unknown>>(row.payload),
      })));
  }

  #map(row: RevisionRow): StoredRevision {
    return {
      entityId: row.entity_id, revisionId: row.revision_id, createdAt: row.created_at,
      payload: this.codec.decode<Record<string, unknown>>(row.payload),
    };
  }
}

/** One damaged version must not take every other one with it. */
function readable<T>(read: () => T): T[] {
  try { return [read()]; } catch { return []; }
}
