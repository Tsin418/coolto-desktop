import type { DatabaseSync } from "node:sqlite";

/** Tables whose rows hold content encrypted with the payload key beside the database. */
const ENCRYPTED_TABLES = ["sync_entities", "local_outbox", "sync_conflicts", "entity_revisions"] as const;

/** Safe on a database file that was only just created and has no tables yet. */
export function holdsEncryptedRows(database: DatabaseSync): boolean {
  return ENCRYPTED_TABLES.some((table) =>
    database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)
      !== undefined
    && database.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get() !== undefined);
}
