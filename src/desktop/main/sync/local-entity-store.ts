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

/** One record as last read: its content stays decrypted while its stored bytes stay the same. */
interface KeptRecord {
  row: EntityRow;
  payload: Record<string, unknown>;
  lastServerPayload: Record<string, unknown> | null;
}

interface KeptList {
  state: string;
  /** By id, in the order of the list. */
  records: ReadonlyMap<string, KeptRecord>;
  damaged: unknown[];
}

export class LocalEntityStore {
  readonly #live = new Map<SyncEntityType, { state: string; ids: ReadonlySet<string> }>();
  /** Pages, reminders and reference lists read a whole kind again and again, mostly unchanged. */
  readonly #lists = new Map<SyncEntityType, KeptList>();

  public constructor(
    private readonly database: DatabaseSync,
    private readonly codec: SyncPayloadCodec,
  ) {}

  public get(entityType: SyncEntityType, entityId: string): LocalEntity | undefined {
    // Reminder checks ask for hundreds of single records that their list has just read.
    const kept = this.#lists.get(entityType);
    const record = kept?.records.get(entityId);
    if (record && kept?.state === this.#state()) return this.#copy(record);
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
    const state = this.#state();
    const kept = this.#lists.get(entityType);
    const list = kept && state === kept.state ? kept : this.#read(entityType, state, kept);
    return {
      // A copy each time: a caller that changes what it got must not change the next read.
      entities: Array.from(list.records.values(), (record) => this.#copy(record)),
      damaged: [...list.damaged],
    };
  }

  /** Forgets what was read; for a purge, after which none of it may stay. */
  public forget(): void {
    this.#lists.clear();
    this.#live.clear();
  }

  /** The records that can be read and are not deleted, kept until this or another connection writes. */
  public liveIds(entityType: SyncEntityType): ReadonlySet<string> {
    const state = this.#state();
    const kept = this.#live.get(entityType);
    if (kept && state === kept.state) return kept.ids;
    const ids = new Set(this.listReadable(entityType).entities
      .filter(({ operation }) => operation !== "delete").map(({ entityId }) => entityId));
    if (state) this.#live.set(entityType, { state, ids });
    return ids;
  }

  /** Changes with every write; undefined inside a transaction, whose rows may still be undone. */
  #state(): string | undefined {
    if (this.database.isTransaction !== false) return undefined;
    return (this.database.prepare(
      "SELECT total_changes() || '/' || data_version AS state FROM pragma_data_version",
    ).get() as { state: string }).state;
  }

  #read(entityType: SyncEntityType, state: string | undefined, before: KeptList | undefined): KeptList {
    const rows = this.database.prepare(`
      SELECT ${columns} FROM sync_entities
      WHERE entity_type = ? ORDER BY changed_at DESC, entity_id
    `).all(entityType) as unknown as EntityRow[];
    const records = new Map<string, KeptRecord>();
    const list: KeptList = { state: state ?? "", records, damaged: [] };
    for (const row of rows) {
      const old = before?.records.get(row.entity_id);
      try {
        records.set(row.entity_id, old && sameBytes(old.row.payload, row.payload)
          && sameBytes(old.row.last_server_payload, row.last_server_payload)
          ? { ...old, row } : { row, ...this.#decode(row) });
      } catch (error: unknown) { list.damaged.push(error); }
    }
    if (state) this.#lists.set(entityType, list);
    return list;
  }

  /** The records with a save problem, without decrypting any. */
  public issueIds(entityType: SyncEntityType): string[] {
    return (this.database.prepare(`
      SELECT entity_id FROM sync_entities
      WHERE entity_type = ? AND sync_status IN ('conflict', 'failed') ORDER BY changed_at DESC, entity_id
    `).all(entityType) as Array<{ entity_id: string }>).map((row) => row.entity_id);
  }

  #copy({ row, payload, lastServerPayload }: KeptRecord): LocalEntity {
    return this.#entity(row, copyJson(payload), copyJson(lastServerPayload));
  }

  #map(row: EntityRow): LocalEntity {
    const { payload, lastServerPayload } = this.#decode(row);
    return this.#entity(row, payload, lastServerPayload);
  }

  #decode(row: EntityRow): Omit<KeptRecord, "row"> {
    return {
      payload: this.codec.decode<Record<string, unknown>>(row.payload),
      lastServerPayload: row.last_server_payload
        ? this.codec.decode<Record<string, unknown>>(row.last_server_payload) : null,
    };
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

function sameBytes(left: Uint8Array | null, right: Uint8Array | null): boolean {
  if (!left || !right) return left === right;
  return Buffer.compare(left, right) === 0;
}

/** A deep copy of decoded JSON. Strings are shared, so long texts cost nothing, unlike structuredClone. */
function copyJson<T>(value: T): T {
  if (Array.isArray(value)) return value.map(copyJson) as T;
  if (!value || typeof value !== "object") return value;
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    const item = copyJson((value as Record<string, unknown>)[key]);
    // Assigning "__proto__" would set the prototype; JSON.parse keeps it as a field.
    if (key === "__proto__") Object.defineProperty(copy, key, { value: item, enumerable: true, writable: true, configurable: true });
    else copy[key] = item;
  }
  return copy as T;
}
