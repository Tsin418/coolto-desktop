import type { DatabaseSync } from "node:sqlite";

import type { SyncEntityType } from "../../../sync/types.js";
import type { LocalEntity } from "./local-sync-types.js";
import { SyncPayloadCodec } from "./payload-codec.js";

interface EntityRow {
  entity_type: SyncEntityType;
  entity_id: string;
  entity_version: number;
  local_version: number;
  sync_status: LocalEntity["syncStatus"];
  operation: LocalEntity["operation"];
  changed_at: string;
  payload: Uint8Array;
  last_server_operation: LocalEntity["lastServerOperation"];
  last_server_payload: Uint8Array | null;
  last_error_code: string | null;
}

const columns = `
  entity_type, entity_id, entity_version, local_version, sync_status,
  operation, changed_at, payload, last_server_operation,
  last_server_payload, last_error_code
`;

export interface ReadableEntities {
  entities: LocalEntity[];
  damaged: unknown[];
}

const DAMAGED_RECORD =
  "有已保存的记录损坏，这一页无法读取。如果有以前的导出文件，请在“设置 → 隐私与数据”用“从导出文件恢复”找回。";

export class LocalEntityStore {
  readonly #live = new Map<SyncEntityType, { state: string; ids: ReadonlySet<string> }>();

  public constructor(
    private readonly database: DatabaseSync,
    private readonly codec: SyncPayloadCodec,
  ) {}

  public get(entityType: SyncEntityType, entityId: string): LocalEntity | undefined {
    const row = this.database.prepare(`
      SELECT ${columns} FROM sync_entities
      WHERE entity_type = ? AND entity_id = ?
    `).get(entityType, entityId) as EntityRow | undefined;
    return row ? this.#map(row) : undefined;
  }

  /** For a record the user fills in again: one that cannot be read comes without its content. */
  public getOrBlank(entityType: SyncEntityType, entityId: string): LocalEntity | undefined {
    try { return this.get(entityType, entityId); } catch {
      const row = this.database.prepare(`
        SELECT ${columns} FROM sync_entities WHERE entity_type = ? AND entity_id = ?
      `).get(entityType, entityId) as unknown as EntityRow;
      return this.#entity(row, {}, null);
    }
  }

  /** All or nothing: a page must not show a shorter list as if that was everything. */
  public list(entityType: SyncEntityType): LocalEntity[] {
    const { entities, damaged } = this.listReadable(entityType);
    if (damaged.length > 0) throw new Error(DAMAGED_RECORD, { cause: damaged[0] });
    return entities;
  }

  /** What can still be read, with one error for each record that cannot. */
  public listReadable(entityType: SyncEntityType): ReadableEntities {
    const rows = this.database.prepare(`
      SELECT ${columns} FROM sync_entities
      WHERE entity_type = ? ORDER BY changed_at DESC, entity_id
    `).all(entityType) as unknown as EntityRow[];
    const entities: LocalEntity[] = [];
    const damaged: unknown[] = [];
    for (const row of rows) {
      try { entities.push(this.#map(row)); } catch (error: unknown) { damaged.push(error); }
    }
    return { entities, damaged };
  }

  /** The records that can be read and are not deleted, kept until this or another connection writes. */
  public liveIds(entityType: SyncEntityType): ReadonlySet<string> {
    const { state } = this.database.prepare(
      "SELECT total_changes() || '/' || data_version AS state FROM pragma_data_version",
    ).get() as { state: string };
    const kept = this.#live.get(entityType);
    if (kept?.state === state) return kept.ids;
    const ids = new Set(this.listReadable(entityType).entities
      .filter(({ operation }) => operation !== "delete").map(({ entityId }) => entityId));
    this.#live.set(entityType, { state, ids });
    return ids;
  }

  /** The records with a save problem, without decrypting any. */
  public issueIds(entityType: SyncEntityType): string[] {
    return (this.database.prepare(`
      SELECT entity_id FROM sync_entities
      WHERE entity_type = ? AND sync_status IN ('conflict', 'failed') ORDER BY changed_at DESC, entity_id
    `).all(entityType) as Array<{ entity_id: string }>).map((row) => row.entity_id);
  }

  #map(row: EntityRow): LocalEntity {
    return this.#entity(row, this.codec.decode<Record<string, unknown>>(row.payload), row.last_server_payload
      ? this.codec.decode<Record<string, unknown>>(row.last_server_payload) : null);
  }

  #entity(row: EntityRow, payload: Record<string, unknown>, lastServerPayload: Record<string, unknown> | null): LocalEntity {
    return {
      entityType: row.entity_type,
      entityId: row.entity_id,
      entityVersion: row.entity_version,
      localVersion: row.local_version,
      syncStatus: row.sync_status,
      operation: row.operation,
      changedAt: row.changed_at,
      payload,
      lastServerOperation: row.last_server_operation ?? null,
      lastServerPayload,
      lastErrorCode: row.last_error_code,
    };
  }
}
