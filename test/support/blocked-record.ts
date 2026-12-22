import type { DatabaseSync } from "node:sqlite";

import type { SyncPayloadCodec } from "../../src/desktop/main/sync/payload-codec.js";

export interface RefusedChange {
  status: "conflict" | "failed";
  errorCode: string;
  /** The version the server kept; left out when it had none to offer. */
  server?: { version: number; operation: "upsert" | "delete"; payload: Record<string, unknown> };
}

/** A record as an older version left it after its server had accepted it. */
export function markAccepted(
  database: DatabaseSync, codec: SyncPayloadCodec, operationId: string,
  version: number, payload: Record<string, unknown>,
): void {
  const { entity_type: type, entity_id: id } = operation(database, operationId);
  database.prepare("DELETE FROM local_outbox WHERE operation_id = ?").run(operationId);
  database.prepare(`
    UPDATE sync_entities SET entity_version = ?, sync_status = 'clean', payload = ?,
      last_server_operation = 'upsert', last_server_payload = ?, last_error_code = NULL
    WHERE entity_type = ? AND entity_id = ?
  `).run(version, codec.encode(payload), codec.encode(payload), type, id);
}

/**
 * A record as an older version left it after its server had refused the change. Nothing in this
 * version writes these rows, but an updated profile can still hold them.
 */
export function markRefused(
  database: DatabaseSync, codec: SyncPayloadCodec, operationId: string, refused: RefusedChange,
): void {
  const { entity_type: type, entity_id: id, payload } = operation(database, operationId);
  const { errorCode, server, status } = refused;
  const serverPayload = server ? codec.encode(server.payload) : null;
  database.prepare("UPDATE local_outbox SET status = ?, last_error_code = ? WHERE operation_id = ?")
    .run(status, errorCode, operationId);
  database.prepare(`
    UPDATE sync_entities SET sync_status = ?, last_error_code = ?,
      entity_version = COALESCE(?, entity_version),
      last_server_operation = COALESCE(?, last_server_operation),
      last_server_payload = COALESCE(?, last_server_payload)
    WHERE entity_type = ? AND entity_id = ?
  `).run(status, errorCode, server?.version ?? null, server?.operation ?? null, serverPayload, type, id);
  if (status !== "conflict") return;
  database.prepare(`
    INSERT INTO sync_conflicts (
      operation_id, entity_type, entity_id, local_payload, server_payload,
      server_operation, server_version, error_code, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '2026-07-29T01:00:00Z')
  `).run(operationId, type, id, payload, serverPayload, server?.operation ?? null, server?.version ?? null, errorCode);
}

function operation(database: DatabaseSync, operationId: string) {
  return database.prepare("SELECT entity_type, entity_id, payload FROM local_outbox WHERE operation_id = ?")
    .get(operationId) as { entity_type: string; entity_id: string; payload: Uint8Array };
}
